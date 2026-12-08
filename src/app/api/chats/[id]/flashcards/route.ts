import { z } from 'zod';
import crypto from 'crypto';
import { asc, eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import db from '@/lib/db';
import { chats, messages } from '@/lib/db/schema';
import configManager from '@/lib/config';
import ModelRegistry from '@/lib/models/registry';
import providerQueueManager from '@/lib/queue';
import {
  resolveRequestUser,
  canAccessProvider,
  canAccessModel,
  checkTokenUsage,
  AuthUser,
} from '@/lib/security/rbac';
import {
  clarifyFlashcardFocus,
  generateFlashcards,
} from '@/lib/agents/flashcards';
import { Block, FlashcardBlock, FlashcardSetData } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const chatModelSchema = z.object({
  providerId: z.string().min(1),
  key: z.string().min(1),
});

const clarifySchema = z.object({
  action: z.literal('clarify'),
  scope: z.enum(['all', 'last', 'single']).default('all'),
  targetMessageId: z.string().max(128).optional(),
  language: z.string().max(32).optional(),
  chatModel: chatModelSchema,
});

const generateSchema = z.object({
  action: z.literal('generate'),
  scope: z.enum(['all', 'last', 'single']).default('all'),
  targetMessageId: z.string().max(128).optional(),
  focusAreas: z.array(z.string().max(120)).max(10).optional().default([]),
  customInstructions: z.string().max(1500).optional().default(''),
  cardCount: z.number().int().min(1).max(30).default(10),
  style: z.enum(['basic', 'cloze', 'definitions', 'mixed']).default('basic'),
  deckName: z.string().max(80).optional(),
  language: z.string().max(32).optional(),
  chatModel: chatModelSchema,
});

const postSchema = z.discriminatedUnion('action', [
  clarifySchema,
  generateSchema,
]);

const cardUpdateSchema = z.object({
  id: z.string().min(1).max(64),
  front: z.string().trim().min(1).max(2000),
  back: z.string().trim().min(1).max(4000),
  tags: z.array(z.string().trim().max(32)).max(6).optional().default([]),
});

const patchSchema = z.object({
  deckName: z.string().trim().min(1).max(80).optional(),
  cards: z.array(cardUpdateSchema).max(60),
});

async function authorizeChatAccess(req: Request, chatId: string) {
  const chatExists = await db.query.chats.findFirst({
    where: eq(chats.id, chatId),
  });

  if (!chatExists) {
    return {
      error: Response.json({ message: 'Chat not found' }, { status: 404 }),
    };
  }

  const user = await resolveRequestUser(req as NextRequest);
  const instanceMode = configManager.getConfig('instanceMode', 'single');

  if (instanceMode === 'multi') {
    if (!user) {
      return {
        error: Response.json({ message: 'Unauthorized' }, { status: 401 }),
      };
    }
    const isOwner = Boolean(chatExists.userId && chatExists.userId === user.id);
    if (user.role !== 'admin' && !isOwner) {
      return {
        error: Response.json({ message: 'Forbidden' }, { status: 403 }),
      };
    }
  }

  return { chatExists, user };
}

async function checkModelAndLimits(
  user: AuthUser | null,
  chatModel: { providerId: string; key: string },
) {
  const disabledModels: string[] =
    configManager.getConfig('disabledModels', []) || [];
  if (disabledModels.includes(chatModel.key)) {
    return Response.json(
      { message: 'This AI model has been disabled by the administrator.' },
      { status: 403 },
    );
  }

  if (user && user.role !== 'admin') {
    if (!canAccessProvider(user, chatModel.providerId)) {
      return Response.json(
        { message: 'You do not have permission to use this AI provider.' },
        { status: 403 },
      );
    }
    if (!canAccessModel(user, chatModel.key)) {
      return Response.json(
        { message: 'You do not have permission to use this AI model.' },
        { status: 403 },
      );
    }

    const usage = await checkTokenUsage(user, chatModel.key);
    if (
      usage.limit5hExceeded ||
      usage.limitWeeklyExceeded ||
      usage.dayLimitExceeded ||
      usage.modelLimit5hExceeded ||
      usage.modelLimitWeeklyExceeded ||
      usage.modelLimitDayExceeded
    ) {
      return Response.json(
        { message: 'Token usage limit exceeded. Please try again later.' },
        { status: 429 },
      );
    }
  }

  return null;
}

function hasReadableTextBlock(blocks: Block[] | null | undefined): boolean {
  if (!Array.isArray(blocks)) return false;
  return blocks.some(
    (b) => b?.type === 'text' && typeof b.data === 'string' && b.data.trim().length > 0,
  );
}

export const POST = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id: chatId } = await params;
    const auth = await authorizeChatAccess(req, chatId);
    if (auth.error) return auth.error;

    const rawBody = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        {
          message: 'Invalid request body',
          errors: parsed.error.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const limitError = await checkModelAndLimits(auth.user ?? null, data.chatModel);
    if (limitError) return limitError;

    const chatMessages = await db.query.messages.findMany({
      where: eq(messages.chatId, chatId),
      orderBy: [asc(messages.id)],
    });

    const usableMessages = chatMessages.filter(
      (m) => m.status !== 'answering' && hasReadableTextBlock(m.responseBlocks),
    );

    if (usableMessages.length === 0) {
      return Response.json(
        { message: 'No completed chat responses available for flashcards.' },
        { status: 400 },
      );
    }

    const registry = new ModelRegistry();
    let llm: any;
    try {
      llm = await registry.loadChatModel(
        data.chatModel.providerId,
        data.chatModel.key,
      );
    } catch (loadErr: any) {
      return Response.json(
        {
          message:
            loadErr?.message ||
            'Failed to load selected chat model. Please check your model settings.',
        },
        { status: 400 },
      );
    }

    const mappedMessages = usableMessages.map((m) => ({
      messageId: m.messageId,
      query: m.query,
      responseBlocks: Array.isArray(m.responseBlocks) ? m.responseBlocks : [],
    }));

    const queueHandle = providerQueueManager.enqueue({
      providerId: data.chatModel.providerId,
      modelKey: data.chatModel.key,
      taskType: 'flashcards',
      title:
        data.action === 'clarify'
          ? 'Flashcards: Analyze Focus Areas'
          : 'Flashcards: Generate Cards',
      chatId,
      userId: auth.user?.id,
    });

    try {
      await queueHandle.waitForTurn();

      if (data.action === 'clarify') {
        const clarification = await clarifyFlashcardFocus({
          messages: mappedMessages,
          scope: data.scope,
          targetMessageId: data.targetMessageId,
          language: data.language,
          llm,
          providerId: data.chatModel.providerId,
          modelKey: data.chatModel.key,
          userId: auth.user?.id,
          chatId,
        });

        queueHandle.finish();
        return Response.json(clarification, { status: 200 });
      }

      const generated = await generateFlashcards({
        messages: mappedMessages,
        scope: data.scope,
        targetMessageId: data.targetMessageId,
        focusAreas: data.focusAreas,
        customInstructions: data.customInstructions,
        cardCount: data.cardCount,
        style: data.style,
        deckName: data.deckName,
        language: data.language,
        llm,
        providerId: data.chatModel.providerId,
        modelKey: data.chatModel.key,
        userId: auth.user?.id,
        chatId,
      });

      const nowIso = new Date().toISOString();
      const flashcardSet: FlashcardSetData = {
        id: crypto.randomBytes(8).toString('hex'),
        deckName: generated.deckName,
        style: data.style,
        focusAreas: data.focusAreas,
        customInstructions: data.customInstructions?.trim() || undefined,
        language: data.language || 'auto',
        scope: data.scope,
        sourceMessageId: data.targetMessageId,
        cards: generated.cards,
        createdAt: nowIso,
        updatedAt: nowIso,
        modelKey: data.chatModel.key,
        providerId: data.chatModel.providerId,
      };

      const lastMessage = usableMessages[usableMessages.length - 1];
      const existingBlocks = Array.isArray(lastMessage.responseBlocks)
        ? lastMessage.responseBlocks.filter((b) => b?.type !== 'flashcards')
        : [];

      const flashcardBlock: FlashcardBlock = {
        id: `fc-${flashcardSet.id}`,
        type: 'flashcards',
        data: flashcardSet,
      };

      // Clear any previous flashcard blocks on earlier messages to avoid duplicates
      db.transaction((tx) => {
        for (const m of chatMessages) {
          if (m.id !== lastMessage.id && Array.isArray(m.responseBlocks)) {
            const hasFc = m.responseBlocks.some((b) => b?.type === 'flashcards');
            if (hasFc) {
              const cleaned = m.responseBlocks.filter(
                (b) => b?.type !== 'flashcards',
              );
              tx.update(messages)
                .set({ responseBlocks: cleaned })
                .where(eq(messages.id, m.id))
                .run();
            }
          }
        }

        tx.update(messages)
          .set({ responseBlocks: [...existingBlocks, flashcardBlock] })
          .where(eq(messages.id, lastMessage.id))
          .run();
      });

      queueHandle.finish();
      return Response.json(
        {
          flashcards: flashcardSet,
          targetMessageId: lastMessage.messageId,
        },
        { status: 200 },
      );
    } catch (err: any) {
      queueHandle.finish(err);
      throw err;
    }
  } catch (err: any) {
    console.error('[FlashcardsAPI] POST error:', err);
    return Response.json(
      {
        message: err?.message || 'Failed to process flashcard request.',
      },
      { status: 500 },
    );
  }
};

export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id: chatId } = await params;
    const auth = await authorizeChatAccess(req, chatId);
    if (auth.error) return auth.error;

    const rawBody = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid flashcards update payload' },
        { status: 400 },
      );
    }

    const chatMessages = await db.query.messages.findMany({
      where: eq(messages.chatId, chatId),
      orderBy: [asc(messages.id)],
    });

    const targetMsg = [...chatMessages]
      .reverse()
      .find(
        (m) =>
          Array.isArray(m.responseBlocks) &&
          m.responseBlocks.some((b) => b?.type === 'flashcards'),
      );

    if (!targetMsg) {
      return Response.json(
        { message: 'No flashcards found in this chat.' },
        { status: 404 },
      );
    }

    const blocks = Array.isArray(targetMsg.responseBlocks)
      ? [...targetMsg.responseBlocks]
      : [];
    const fcIndex = blocks.findIndex((b) => b?.type === 'flashcards');
    const existingBlock = blocks[fcIndex] as FlashcardBlock;

    const updatedData: FlashcardSetData = {
      ...existingBlock.data,
      deckName: parsed.data.deckName ?? existingBlock.data.deckName,
      cards: parsed.data.cards.map((c) => ({
        id: c.id,
        front: c.front,
        back: c.back,
        tags: Array.from(
          new Set(
            (c.tags || [])
              .map((t) =>
                t
                  .trim()
                  .toLowerCase()
                  .replace(/\s+/g, '-')
                  .slice(0, 32),
              )
              .filter(Boolean),
          ),
        ),
      })),
      updatedAt: new Date().toISOString(),
    };

    blocks[fcIndex] = {
      ...existingBlock,
      data: updatedData,
    };

    await db
      .update(messages)
      .set({ responseBlocks: blocks })
      .where(eq(messages.id, targetMsg.id))
      .execute();

    return Response.json(
      {
        flashcards: updatedData,
        targetMessageId: targetMsg.messageId,
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('[FlashcardsAPI] PATCH error:', err);
    return Response.json(
      { message: 'Failed to update flashcards.' },
      { status: 500 },
    );
  }
};

export const DELETE = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id: chatId } = await params;
    const auth = await authorizeChatAccess(req, chatId);
    if (auth.error) return auth.error;

    const chatMessages = await db.query.messages.findMany({
      where: eq(messages.chatId, chatId),
    });

    db.transaction((tx) => {
      for (const m of chatMessages) {
        if (
          Array.isArray(m.responseBlocks) &&
          m.responseBlocks.some((b) => b?.type === 'flashcards')
        ) {
          const cleaned = m.responseBlocks.filter(
            (b) => b?.type !== 'flashcards',
          );
          tx.update(messages)
            .set({ responseBlocks: cleaned })
            .where(eq(messages.id, m.id))
            .run();
        }
      }
    });

    return Response.json({ success: true }, { status: 200 });
  } catch (err: any) {
    console.error('[FlashcardsAPI] DELETE error:', err);
    return Response.json(
      { message: 'Failed to delete flashcards.' },
      { status: 500 },
    );
  }
};
