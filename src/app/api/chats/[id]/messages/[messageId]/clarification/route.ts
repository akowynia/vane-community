export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chats, messages } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import { canAccessArtifact } from '@/lib/artifacts/service';

const resolveSchema = z.object({
  clarificationId: z.string().min(1),
  status: z.enum(['answered', 'skipped']),
  selectedOption: z.string().nullable().optional(),
  customText: z.string().nullable().optional(),
});

export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) => {
  try {
    const { id: chatId, messageId } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const chat = await db.query.chats.findFirst({
      where: eq(chats.id, chatId),
    });

    if (!chat) {
      return Response.json({ message: 'Chat not found.' }, { status: 404 });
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
    const parsed = resolveSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          message: 'Invalid clarification payload',
          errors: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const msg = await db.query.messages.findFirst({
      where: and(
        eq(messages.chatId, chatId),
        eq(messages.messageId, messageId),
      ),
    });

    if (!msg) {
      return Response.json({ message: 'Message not found.' }, { status: 404 });
    }

    const blocks = Array.isArray(msg.responseBlocks)
      ? [...msg.responseBlocks]
      : [];
    const updatedBlocks = blocks.map((b: any) => {
      if (
        b?.type === 'clarification' &&
        b.data?.id === parsed.data.clarificationId
      ) {
        return {
          ...b,
          data: {
            ...b.data,
            status: parsed.data.status,
            selectedOption: parsed.data.selectedOption ?? null,
            customText: parsed.data.customText ?? null,
          },
        };
      }
      return b;
    });

    await db
      .update(messages)
      .set({ responseBlocks: updatedBlocks })
      .where(
        and(eq(messages.chatId, chatId), eq(messages.messageId, messageId)),
      )
      .execute();

    return Response.json({ success: true }, { status: 200 });
  } catch (err: any) {
    console.error('Error updating clarification status:', err);
    return Response.json(
      { message: err?.message || 'Failed to update clarification.' },
      { status: 500 },
    );
  }
};
