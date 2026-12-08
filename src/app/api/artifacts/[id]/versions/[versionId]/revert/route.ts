export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chatArtifacts, chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  canAccessArtifact,
  revertChatArtifactToVersion,
} from '@/lib/artifacts/service';

export const POST = async (
  req: Request,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) => {
  try {
    const { id, versionId } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const existing = await db.query.chatArtifacts.findFirst({
      where: eq(chatArtifacts.id, id),
    });
    if (!existing) {
      return Response.json({ message: 'Artifact not found.' }, { status: 404 });
    }

    const chat = await db.query.chats.findFirst({
      where: eq(chats.id, existing.chatId),
      columns: { userId: true },
    });

    if (
      !canAccessArtifact({
        user,
        instanceMode,
        ownerUserId: existing.userId,
        chatOwnerUserId: chat?.userId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const reverted = await revertChatArtifactToVersion({
      artifactId: id,
      versionId,
    });

    return Response.json(reverted, { status: 200 });
  } catch (err: any) {
    console.error('Error reverting artifact version:', err);
    return Response.json(
      { message: err?.message || 'Failed to revert artifact version.' },
      { status: err?.message === 'Version not found' ? 404 : 500 },
    );
  }
};
