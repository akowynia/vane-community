export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import { canAccessArtifact, createChatArtifact } from '@/lib/artifacts/service';
import { importFileToArtifact } from '@/lib/artifacts/importer';
import { isValidArtifactMode } from '@/lib/artifacts/modes';
import { ArtifactMode } from '@/lib/types';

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
            'Chat must have at least one message before importing artifacts.',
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

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return Response.json(
        { message: 'Expected multipart form-data with a file field.' },
        { status: 400 },
      );
    }

    const file = formData.get('file');
    if (!file || !(file instanceof File)) {
      return Response.json(
        { message: 'Missing file to import.' },
        { status: 400 },
      );
    }

    const rawMode = formData.get('mode');
    const modeOverride: ArtifactMode | undefined =
      typeof rawMode === 'string' && isValidArtifactMode(rawMode)
        ? rawMode
        : undefined;
    const rawTitle = formData.get('title');
    const titleOverride =
      typeof rawTitle === 'string' && rawTitle.trim()
        ? rawTitle.trim()
        : undefined;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let imported;
    try {
      imported = await importFileToArtifact({
        buffer,
        filename: file.name,
        mimeType: file.type,
        modeOverride,
        titleOverride,
      });
    } catch (importErr: any) {
      return Response.json(
        { message: importErr?.message || 'Failed to parse imported file.' },
        { status: 400 },
      );
    }

    const created = await createChatArtifact({
      chatId,
      userId: user?.id || chat.userId || null,
      title: imported.title,
      kind: imported.kind,
      mode: imported.mode,
      targetFormat: imported.targetFormat,
      language: imported.language,
      content: imported.content,
      summary: 'Imported from file',
      author: 'user',
    });

    return Response.json(created, { status: 201 });
  } catch (err: any) {
    console.error('Error importing artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to import artifact.' },
      { status: 500 },
    );
  }
};
