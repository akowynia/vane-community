export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  canAccessArtifact,
  createChatArtifact,
  listArtifactsForChat,
} from '@/lib/artifacts/service';

const createArtifactSchema = z.object({
  title: z.string().trim().min(1).max(160),
  kind: z
    .enum([
      'note',
      'docx',
      'code',
      'diagram',
      'table',
      'spreadsheet',
      'presentation',
      'pdf',
      'html',
      'data',
    ])
    .default('note'),
  mode: z
    .enum([
      'general',
      'report',
      'statement',
      'specification',
      'protocol',
      'proposal',
      'audit',
      'academic',
      'spreadsheet',
      'presentation',
      'code',
    ])
    .default('general'),
  targetFormat: z.string().trim().max(24).nullable().optional(),
  language: z.string().trim().max(40).nullable().optional(),
  content: z.string().max(500000).default(''),
  docxStyleConfig: z
    .object({
      pageSize: z.enum(['A4', 'LETTER']).optional(),
      includeSources: z.boolean().optional(),
      includeMetadata: z.boolean().optional(),
      subtitle: z.string().max(200).optional(),
      theme: z.enum(['vane', 'corporate', 'academic', 'minimal']).optional(),
      tone: z
        .enum(['formal', 'executive', 'technical', 'academic', 'concise'])
        .optional(),
      includeCover: z.boolean().optional(),
      includeToc: z.boolean().optional(),
      includePageNumbers: z.boolean().optional(),
      author: z.string().max(120).optional(),
      organization: z.string().max(160).optional(),
      documentNumber: z.string().max(80).optional(),
      reportingPeriod: z.string().max(120).optional(),
      slideTheme: z
        .enum([
          'dark-modern',
          'minimal-light',
          'cyber-tech',
          'business-emerald',
          'warm-gold',
        ])
        .optional(),
    })
    .optional(),
});

export const GET = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id: chatId } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const chat = await db.query.chats.findFirst({
      where: eq(chats.id, chatId),
    });

    if (
      chat &&
      !canAccessArtifact({
        user,
        instanceMode,
        chatOwnerUserId: chat.userId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const artifacts = await listArtifactsForChat(chatId);
    const visibleArtifacts =
      instanceMode === 'multi' && user && user.role !== 'admin'
        ? artifacts.filter(
            (a) => a.userId === user.id || (chat && chat.userId === user.id),
          )
        : artifacts;

    return Response.json({ artifacts: visibleArtifacts }, { status: 200 });
  } catch (err: any) {
    console.error('Error loading chat artifacts:', err);
    return Response.json(
      { message: err?.message || 'Failed to load chat artifacts.' },
      { status: 500 },
    );
  }
};

export const POST = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id: chatId } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const chat = await db.query.chats.findFirst({
      where: eq(chats.id, chatId),
    });

    if (!chat) {
      return Response.json(
        {
          message:
            'Chat must have at least one message before adding artifacts.',
        },
        { status: 404 },
      );
    }

    if (
      !canAccessArtifact({
        user,
        instanceMode,
        chatOwnerUserId: chat.userId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = createArtifactSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid artifact payload', errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const created = await createChatArtifact({
      chatId,
      userId: user?.id || chat.userId || null,
      title: parsed.data.title,
      kind: parsed.data.kind,
      mode: parsed.data.mode,
      targetFormat: parsed.data.targetFormat,
      language: parsed.data.language,
      content: parsed.data.content,
      docxStyleConfig: parsed.data.docxStyleConfig,
      summary: 'Created manually',
      author: 'user',
    });

    return Response.json(created, { status: 201 });
  } catch (err: any) {
    console.error('Error creating chat artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to create artifact.' },
      { status: 500 },
    );
  }
};
