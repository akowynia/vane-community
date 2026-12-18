export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import JSZip from 'jszip';
import { eq, inArray } from 'drizzle-orm';
import db, { ensureChatArtifactsTables } from '@/lib/db';
import { chatArtifacts, chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  canAccessArtifact,
  listArtifactsForChat,
} from '@/lib/artifacts/service';
import { renderArtifactForDownload } from '@/lib/artifacts/exporter';
import { ChatArtifactRecord } from '@/lib/types';

const bundleRequestSchema = z.object({
  artifactIds: z.array(z.string().min(1)).max(50).optional(),
  chatId: z.string().min(1).optional(),
  format: z
    .enum(['native', 'docx', 'xlsx', 'pptx', 'html', 'md', 'txt'])
    .default('native'),
});

function ensureUniqueFilename(
  filename: string,
  usedNames: Set<string>,
): string {
  const dotIdx = filename.lastIndexOf('.');
  const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';

  let candidate = filename;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${base}_${counter}${ext}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export const POST = async (req: Request) => {
  try {
    ensureChatArtifactsTables();
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = bundleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          message: 'Invalid export bundle payload',
          errors: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const { artifactIds, chatId, format } = parsed.data;
    let candidates: ChatArtifactRecord[] = [];

    if (artifactIds && artifactIds.length > 0) {
      const rows = await db.query.chatArtifacts.findMany({
        where: inArray(chatArtifacts.id, artifactIds),
      });
      candidates = rows.map((r: any) => ({
        ...r,
        sources: Array.isArray(r.sources) ? r.sources : [],
        docxStyleConfig: r.docxStyleConfig || {},
      }));
    } else if (chatId) {
      candidates = await listArtifactsForChat(chatId);
    } else {
      return Response.json(
        { message: 'Provide artifactIds or chatId.' },
        { status: 400 },
      );
    }

    if (candidates.length === 0) {
      return Response.json(
        { message: 'No artifacts found for export.' },
        { status: 404 },
      );
    }

    const uniqueChatIds = Array.from(new Set(candidates.map((a) => a.chatId)));
    const chatRows = await db.query.chats.findMany({
      where: inArray(chats.id, uniqueChatIds),
      columns: { id: true, userId: true },
    });
    const chatOwnerMap = new Map(chatRows.map((c) => [c.id, c.userId]));

    const accessible = candidates.filter((art) =>
      canAccessArtifact({
        user,
        instanceMode,
        ownerUserId: art.userId,
        chatOwnerUserId: chatOwnerMap.get(art.chatId),
      }),
    );

    if (accessible.length === 0) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const JSZipConstructor = (JSZip as any).default || JSZip;
    const zip = new JSZipConstructor();
    const usedNames = new Set<string>();
    const manifest: Array<{
      id: string;
      title: string;
      kind: string;
      mode: string;
      version: number;
      filename: string;
    }> = [];

    for (const art of accessible.slice(0, 50)) {
      const rendered = await renderArtifactForDownload({
        artifact: art,
        requestedFormat: format === 'native' ? undefined : format,
      });
      const entryName = ensureUniqueFilename(rendered.filename, usedNames);
      zip.file(entryName, rendered.data);
      manifest.push({
        id: art.id,
        title: art.title,
        kind: art.kind,
        mode: art.mode || 'general',
        version: art.currentVersion,
        filename: entryName,
      });
    }

    zip.file(
      'manifest.json',
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          count: manifest.length,
          format,
          artifacts: manifest,
        },
        null,
        2,
      ),
    );

    const zipBytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition':
          'attachment; filename="vane-artifacts-bundle.zip"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('Error exporting artifact bundle:', err);
    return Response.json(
      { message: err?.message || 'Failed to export artifact bundle.' },
      { status: 500 },
    );
  }
};
