export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  canAccessArtifact,
  getArtifactWithVersions,
} from '@/lib/artifacts/service';
import { renderArtifactForDownload } from '@/lib/artifacts/exporter';
import { buildContentDispositionHeader } from '@/lib/artifacts/helpers';

export const GET = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const { artifact, versions } = await getArtifactWithVersions(id);
    if (!artifact) {
      return Response.json({ message: 'Artifact not found.' }, { status: 404 });
    }

    const chat = await db.query.chats.findFirst({
      where: eq(chats.id, artifact.chatId),
      columns: { userId: true },
    });

    if (
      !canAccessArtifact({
        user,
        instanceMode,
        ownerUserId: artifact.userId,
        chatOwnerUserId: chat?.userId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const url = new URL(req.url);
    const versionId = url.searchParams.get('versionId');
    const requestedFormat = (
      url.searchParams.get('format') || ''
    ).toLowerCase();

    const targetVersion = versionId
      ? versions.find((v) => v.id === versionId)
      : null;

    if (versionId && !targetVersion) {
      return Response.json({ message: 'Version not found.' }, { status: 404 });
    }

    const rendered = await renderArtifactForDownload({
      artifact,
      requestedFormat,
      targetVersion,
    });

    const headers: Record<string, string> = {
      'Content-Type': rendered.mimeType,
      'Content-Disposition': buildContentDispositionHeader(rendered.filename),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    };

    if (rendered.isActiveMarkup) {
      headers['Content-Security-Policy'] = 'sandbox';
    }

    const body =
      rendered.data instanceof Uint8Array
        ? Buffer.from(rendered.data)
        : rendered.data;

    return new Response(body, {
      status: 200,
      headers,
    });
  } catch (err: any) {
    console.error('Error downloading artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to download artifact.' },
      { status: 500 },
    );
  }
};
