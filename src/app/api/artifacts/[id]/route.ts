export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { chatArtifacts, chatArtifactVersions, chats } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  canDeleteOwnedEntity,
  requireDeleteActor,
} from '@/lib/security/bulkDelete';
import {
  canAccessArtifact,
  getArtifactWithVersions,
  updateChatArtifactMetadata,
  updateChatArtifactWithVersion,
} from '@/lib/artifacts/service';

const docxStyleConfigSchema = z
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
  .optional();

const updateArtifactSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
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
    .optional(),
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
    .optional(),
  targetFormat: z.string().trim().max(24).nullable().optional(),
  language: z.string().trim().max(40).nullable().optional(),
  content: z.string().max(500000).optional(),
  metadataOnly: z.boolean().optional(),
  docxStyleConfig: docxStyleConfigSchema,
  summary: z.string().max(200).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

async function loadParentChatOwner(chatId: string): Promise<string | null> {
  const chat = await db.query.chats.findFirst({
    where: eq(chats.id, chatId),
    columns: { userId: true },
  });
  return chat?.userId || null;
}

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

    const chatOwnerUserId = await loadParentChatOwner(artifact.chatId);
    if (
      !canAccessArtifact({
        user,
        instanceMode,
        ownerUserId: artifact.userId,
        chatOwnerUserId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    return Response.json({ artifact, versions }, { status: 200 });
  } catch (err: any) {
    console.error('Error getting artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to load artifact.' },
      { status: 500 },
    );
  }
};

export const PATCH = async (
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

    const existing = await db.query.chatArtifacts.findFirst({
      where: eq(chatArtifacts.id, id),
    });
    if (!existing) {
      return Response.json({ message: 'Artifact not found.' }, { status: 404 });
    }

    const chatOwnerUserId = await loadParentChatOwner(existing.chatId);
    if (
      !canAccessArtifact({
        user,
        instanceMode,
        ownerUserId: existing.userId,
        chatOwnerUserId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = updateArtifactSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid update payload', errors: parsed.error.issues },
        { status: 400 },
      );
    }

    if (parsed.data.metadataOnly || parsed.data.content === undefined) {
      const updated = await updateChatArtifactMetadata({
        artifactId: id,
        title: parsed.data.title,
        kind: parsed.data.kind,
        mode: parsed.data.mode,
        targetFormat: parsed.data.targetFormat,
        language: parsed.data.language,
        docxStyleConfig: parsed.data.docxStyleConfig,
      });
      return Response.json(updated, { status: 200 });
    }

    try {
      const updated = await updateChatArtifactWithVersion({
        artifactId: id,
        title: parsed.data.title,
        kind: parsed.data.kind,
        mode: parsed.data.mode,
        targetFormat: parsed.data.targetFormat,
        language: parsed.data.language,
        content: parsed.data.content,
        docxStyleConfig: parsed.data.docxStyleConfig,
        summary: parsed.data.summary || 'Manual edit',
        author: 'user',
        expectedVersion: parsed.data.expectedVersion,
      });

      return Response.json(updated, { status: 200 });
    } catch (updateErr: any) {
      if (updateErr?.message === 'VERSION_CONFLICT') {
        return Response.json(
          {
            message:
              'Artifact was modified concurrently. Please refresh before saving.',
          },
          { status: 409 },
        );
      }
      throw updateErr;
    }
  } catch (err: any) {
    console.error('Error updating artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to update artifact.' },
      { status: 500 },
    );
  }
};

export const DELETE = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    const { id } = await params;
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    const authError = requireDeleteActor(user, instanceMode);
    if (authError) {
      return authError;
    }

    const existing = await db.query.chatArtifacts.findFirst({
      where: eq(chatArtifacts.id, id),
    });
    if (!existing) {
      return Response.json({ message: 'Artifact not found.' }, { status: 404 });
    }

    const chatOwnerUserId = await loadParentChatOwner(existing.chatId);
    if (
      !canDeleteOwnedEntity({
        user,
        instanceMode,
        ownerUserId: existing.userId,
        parentOwnerUserId: chatOwnerUserId,
      })
    ) {
      return Response.json({ message: 'Forbidden' }, { status: 403 });
    }

    db.transaction((tx) => {
      tx.delete(chatArtifactVersions)
        .where(eq(chatArtifactVersions.artifactId, id))
        .run();
      tx.delete(chatArtifacts).where(eq(chatArtifacts.id, id)).run();
    });

    return Response.json({ success: true }, { status: 200 });
  } catch (err: any) {
    console.error('Error deleting artifact:', err);
    return Response.json(
      { message: err?.message || 'Failed to delete artifact.' },
      { status: 500 },
    );
  }
};
