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
import {
  getDefaultExtensionForArtifact,
  getMimeTypeForArtifact,
  markdownTableToSafeCsv,
  sanitizeArtifactFilename,
  stripThinkingFromArtifact,
} from '@/lib/artifacts/helpers';
import { generateDocxUint8Array } from '@/lib/export/exportDocx';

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
    const requestedFormat = (url.searchParams.get('format') || '').toLowerCase();

    const targetVersion = versionId
      ? versions.find((v) => v.id === versionId)
      : null;

    if (versionId && !targetVersion) {
      return Response.json({ message: 'Version not found.' }, { status: 404 });
    }

    const title = targetVersion?.title || artifact.title;
    const rawContent = targetVersion?.content ?? artifact.content;
    const content = stripThinkingFromArtifact(rawContent);
    const kind = targetVersion?.kind || artifact.kind;

    const effectiveFormat =
      requestedFormat ||
      getDefaultExtensionForArtifact(kind, artifact.language);

    if (effectiveFormat === 'docx') {
      const styleCfg = artifact.docxStyleConfig || {};
      const sourcesList = Array.isArray(artifact.sources)
        ? artifact.sources.map((s: any) => ({
            title: s?.metadata?.title || s?.title,
            url: s?.metadata?.url || s?.url,
            snippet: s?.content || s?.snippet,
          }))
        : [];

      const docxBytes = await generateDocxUint8Array({
        documentTitle: title,
        includeSources: styleCfg.includeSources ?? true,
        includeMetadata: styleCfg.includeMetadata ?? true,
        pageSize: styleCfg.pageSize || 'A4',
        singleDocumentMode: true,
        sections: [
          {
            title,
            subtitle: styleCfg.subtitle,
            date: new Date(
              targetVersion?.createdAt || artifact.updatedAt,
            ).toLocaleDateString(),
            content,
            sources: sourcesList,
          },
        ],
      });

      const filename = sanitizeArtifactFilename(title, 'docx');
      return new Response(Buffer.from(docxBytes), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    }

    let bodyText = content;
    let mimeType = getMimeTypeForArtifact(kind, artifact.language);
    let ext = effectiveFormat;

    if (effectiveFormat === 'csv') {
      bodyText = markdownTableToSafeCsv(content);
      mimeType = 'text/csv; charset=utf-8';
    } else if (effectiveFormat === 'md') {
      mimeType = 'text/markdown; charset=utf-8';
    } else if (effectiveFormat === 'txt') {
      mimeType = 'text/plain; charset=utf-8';
    } else {
      ext = getDefaultExtensionForArtifact(kind, artifact.language);
      mimeType = `${mimeType}; charset=utf-8`;
    }

    const filename = sanitizeArtifactFilename(title, ext);
    return new Response(bodyText, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('Error downloading artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to download artifact.' },
      { status: 500 },
    );
  }
};
