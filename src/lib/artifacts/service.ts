import crypto from 'crypto';
import db, { ensureChatArtifactsTables } from '@/lib/db';
import { chatArtifacts, chatArtifactVersions, chats } from '@/lib/db/schema';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import {
  ArtifactKind,
  ArtifactMode,
  ChatArtifactRecord,
  ChatArtifactVersionRecord,
  DocxStyleConfig,
} from '@/lib/types';
import {
  getMimeTypeForArtifact,
  slugifyArtifactTitle,
  stripThinkingFromArtifact,
} from './helpers';
import { getArtifactModeConfig } from './modes';
import { computeLineDiff, getDiffStats } from '@/lib/scratchpad/diff';
import { AuthUser } from '@/lib/security/rbac';

/**
 * Checks if a user can read or modify a chat-owned artifact in single/multi mode.
 */
export function canAccessArtifact(params: {
  user: AuthUser | null;
  instanceMode: string;
  ownerUserId?: string | null;
  chatOwnerUserId?: string | null;
}): boolean {
  const { user, instanceMode, ownerUserId, chatOwnerUserId } = params;
  if (instanceMode !== 'multi') return true;
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (ownerUserId && ownerUserId === user.id) return true;
  if (chatOwnerUserId && chatOwnerUserId === user.id) return true;
  return false;
}

/**
 * Lists all artifacts associated with a specific chat.
 */
export async function listArtifactsForChat(
  chatId: string,
): Promise<ChatArtifactRecord[]> {
  ensureChatArtifactsTables();
  const rows = await db.query.chatArtifacts.findMany({
    where: eq(chatArtifacts.chatId, chatId),
    orderBy: [desc(chatArtifacts.updatedAt)],
  });
  return rows.map(normalizeArtifactRow);
}

/**
 * Lists all artifacts accessible to the current user across all chats.
 */
export async function listArtifactsForUser(params: {
  user: AuthUser | null;
  instanceMode: string;
}): Promise<Array<ChatArtifactRecord & { chatTitle?: string }>> {
  ensureChatArtifactsTables();
  const { user, instanceMode } = params;

  let rows: any[] = [];
  if (instanceMode === 'multi') {
    if (!user) return [];
    if (user.role === 'admin') {
      rows = await db.query.chatArtifacts.findMany({
        orderBy: [desc(chatArtifacts.updatedAt)],
      });
    } else {
      rows = await db.query.chatArtifacts.findMany({
        where: or(
          eq(chatArtifacts.userId, user.id),
          isNull(chatArtifacts.userId),
        ),
        orderBy: [desc(chatArtifacts.updatedAt)],
      });
      const allUserChats = await db.query.chats.findMany({
        where: eq(chats.userId, user.id),
        columns: { id: true, title: true },
      });
      const ownedChatIds = new Set(allUserChats.map((c) => c.id));
      rows = rows.filter(
        (r) => r.userId === user.id || ownedChatIds.has(r.chatId),
      );
    }
  } else {
    rows = await db.query.chatArtifacts.findMany({
      orderBy: [desc(chatArtifacts.updatedAt)],
    });
  }

  const allChats = await db.query.chats.findMany({
    columns: { id: true, title: true },
  });
  const chatTitleMap = new Map(allChats.map((c) => [c.id, c.title]));

  return rows.map((row) => ({
    ...normalizeArtifactRow(row),
    chatTitle: chatTitleMap.get(row.chatId) || undefined,
  }));
}

/**
 * Creates a new chat artifact and its initial version snapshot transactionally.
 */
export async function createChatArtifact(input: {
  id?: string;
  chatId: string;
  userId?: string | null;
  title: string;
  kind: ArtifactKind;
  mode?: ArtifactMode;
  targetFormat?: string | null;
  language?: string | null;
  content: string;
  docxStyleConfig?: DocxStyleConfig;
  sourceMessageId?: string | null;
  sources?: any[];
  prompt?: string | null;
  summary?: string | null;
  author?: 'ai' | 'user';
}): Promise<{
  artifact: ChatArtifactRecord;
  versionNumber: number;
}> {
  ensureChatArtifactsTables();
  const now = new Date().toISOString();
  const id = input.id || crypto.randomUUID();
  const cleanTitle = (input.title || 'Untitled Artifact').trim().slice(0, 160);
  const cleanContent = stripThinkingFromArtifact(input.content || '');
  const mimeType = getMimeTypeForArtifact(input.kind, input.language);
  const slug = slugifyArtifactTitle(cleanTitle);
  const mode: ArtifactMode = input.mode || 'general';
  const modeCfg = getArtifactModeConfig(mode);
  const targetFormat =
    input.targetFormat !== undefined
      ? input.targetFormat
      : modeCfg.defaultFormat;

  const styleConfig: DocxStyleConfig = {
    pageSize: 'A4',
    includeSources: true,
    includeMetadata: true,
    includePageNumbers: true,
    theme: modeCfg.defaultTheme,
    tone: modeCfg.defaultTone,
    ...(input.docxStyleConfig || {}),
  };

  db.transaction((tx) => {
    tx.insert(chatArtifacts)
      .values({
        id,
        chatId: input.chatId,
        userId: input.userId || null,
        title: cleanTitle,
        slug,
        kind: input.kind,
        mode,
        targetFormat: targetFormat || null,
        language: input.language || null,
        mimeType,
        content: cleanContent,
        docxStyleConfig: styleConfig,
        currentVersion: 1,
        sourceMessageId: input.sourceMessageId || null,
        sources: Array.isArray(input.sources) ? input.sources : [],
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(chatArtifactVersions)
      .values({
        id: crypto.randomUUID(),
        artifactId: id,
        versionNumber: 1,
        title: cleanTitle,
        content: cleanContent,
        kind: input.kind,
        mode,
        summary: input.summary || 'Initial version',
        prompt: input.prompt || null,
        author: input.author || 'ai',
        createdAt: now,
      })
      .run();
  });

  const created = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, id),
  });

  return {
    artifact: normalizeArtifactRow(created),
    versionNumber: 1,
  };
}

/**
 * Updates an existing artifact and records a new immutable version snapshot.
 */
export async function updateChatArtifactWithVersion(input: {
  artifactId: string;
  title?: string;
  kind?: ArtifactKind;
  mode?: ArtifactMode;
  targetFormat?: string | null;
  language?: string | null;
  content: string;
  docxStyleConfig?: DocxStyleConfig;
  sourceMessageId?: string | null;
  sources?: any[];
  prompt?: string | null;
  summary?: string | null;
  author?: 'ai' | 'user';
  expectedVersion?: number;
}): Promise<{
  artifact: ChatArtifactRecord;
  versionNumber: number;
  addedLines: number;
  removedLines: number;
}> {
  ensureChatArtifactsTables();
  const existing = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, input.artifactId),
  });

  if (!existing) {
    throw new Error('Artifact not found');
  }

  if (
    input.expectedVersion !== undefined &&
    existing.currentVersion !== input.expectedVersion
  ) {
    throw new Error('VERSION_CONFLICT');
  }

  const now = new Date().toISOString();
  const nextTitle = (input.title || existing.title).trim().slice(0, 160);
  const nextKind = (input.kind || existing.kind) as ArtifactKind;
  const nextMode = (input.mode || existing.mode || 'general') as ArtifactMode;
  const nextTargetFormat =
    input.targetFormat !== undefined
      ? input.targetFormat
      : existing.targetFormat;
  const nextLanguage =
    input.language !== undefined ? input.language : existing.language;
  const nextContent = stripThinkingFromArtifact(input.content);
  const nextMimeType = getMimeTypeForArtifact(nextKind, nextLanguage);
  const nextSlug = slugifyArtifactTitle(nextTitle);

  const existingSources = Array.isArray(existing.sources)
    ? existing.sources
    : [];
  const incomingSources = Array.isArray(input.sources) ? input.sources : [];
  const mergedSources = [...existingSources, ...incomingSources].filter(
    (s, idx, arr) =>
      idx ===
      arr.findIndex(
        (o) =>
          (o?.metadata?.url && o.metadata.url === s?.metadata?.url) ||
          (o?.metadata?.title && o.metadata.title === s?.metadata?.title),
      ),
  );

  const existingStyle =
    typeof existing.docxStyleConfig === 'string'
      ? JSON.parse(existing.docxStyleConfig || '{}')
      : existing.docxStyleConfig || {};
  const nextStyleConfig: DocxStyleConfig = {
    ...existingStyle,
    ...(input.docxStyleConfig || {}),
  };

  const diffLines = computeLineDiff(existing.content || '', nextContent);
  const diffStats = getDiffStats(diffLines);

  const versions = await db.query.chatArtifactVersions.findMany({
    where: eq(chatArtifactVersions.artifactId, input.artifactId),
    orderBy: [desc(chatArtifactVersions.versionNumber)],
  });
  const nextVersionNumber = Math.max(
    existing.currentVersion + 1,
    (versions[0]?.versionNumber || 0) + 1,
  );

  db.transaction((tx) => {
    tx.update(chatArtifacts)
      .set({
        title: nextTitle,
        slug: nextSlug,
        kind: nextKind,
        mode: nextMode,
        targetFormat: nextTargetFormat || null,
        language: nextLanguage || null,
        mimeType: nextMimeType,
        content: nextContent,
        docxStyleConfig: nextStyleConfig,
        currentVersion: nextVersionNumber,
        sourceMessageId: input.sourceMessageId || existing.sourceMessageId,
        sources: mergedSources,
        updatedAt: now,
      })
      .where(and(eq(chatArtifacts.id, input.artifactId)))
      .run();

    tx.insert(chatArtifactVersions)
      .values({
        id: crypto.randomUUID(),
        artifactId: input.artifactId,
        versionNumber: nextVersionNumber,
        title: nextTitle,
        content: nextContent,
        kind: nextKind,
        mode: nextMode,
        summary:
          input.summary ||
          `Updated (+${diffStats.added} / -${diffStats.removed} lines)`,
        prompt: input.prompt || null,
        author: input.author || 'ai',
        createdAt: now,
      })
      .run();
  });

  const updated = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, input.artifactId),
  });

  return {
    artifact: normalizeArtifactRow(updated),
    versionNumber: nextVersionNumber,
    addedLines: diffStats.added,
    removedLines: diffStats.removed,
  };
}

/**
 * Updates artifact style, metadata, mode, or title without bumping content version history.
 */
export async function updateChatArtifactMetadata(input: {
  artifactId: string;
  title?: string;
  kind?: ArtifactKind;
  mode?: ArtifactMode;
  targetFormat?: string | null;
  language?: string | null;
  docxStyleConfig?: DocxStyleConfig;
}): Promise<{ artifact: ChatArtifactRecord }> {
  ensureChatArtifactsTables();
  const existing = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, input.artifactId),
  });

  if (!existing) {
    throw new Error('Artifact not found');
  }

  const now = new Date().toISOString();
  const nextTitle = (input.title || existing.title).trim().slice(0, 160);
  const nextKind = (input.kind || existing.kind) as ArtifactKind;
  const nextMode = (input.mode || existing.mode || 'general') as ArtifactMode;
  const nextTargetFormat =
    input.targetFormat !== undefined
      ? input.targetFormat
      : existing.targetFormat;
  const nextLanguage =
    input.language !== undefined ? input.language : existing.language;
  const nextMimeType = getMimeTypeForArtifact(nextKind, nextLanguage);
  const nextSlug = slugifyArtifactTitle(nextTitle);

  const existingStyle =
    typeof existing.docxStyleConfig === 'string'
      ? JSON.parse(existing.docxStyleConfig || '{}')
      : existing.docxStyleConfig || {};
  const nextStyleConfig: DocxStyleConfig = {
    ...existingStyle,
    ...(input.docxStyleConfig || {}),
  };

  await db
    .update(chatArtifacts)
    .set({
      title: nextTitle,
      slug: nextSlug,
      kind: nextKind,
      mode: nextMode,
      targetFormat: nextTargetFormat || null,
      language: nextLanguage || null,
      mimeType: nextMimeType,
      docxStyleConfig: nextStyleConfig,
      updatedAt: now,
    })
    .where(eq(chatArtifacts.id, input.artifactId))
    .execute();

  const updated = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, input.artifactId),
  });

  return {
    artifact: normalizeArtifactRow(updated),
  };
}

/**
 * Reverts an artifact to an archived version by creating a new forward version snapshot.
 */
export async function revertChatArtifactToVersion(input: {
  artifactId: string;
  versionId: string;
}): Promise<{
  artifact: ChatArtifactRecord;
  versionNumber: number;
}> {
  ensureChatArtifactsTables();
  const targetVersion = await db.query.chatArtifactVersions.findFirst({
    where: and(
      eq(chatArtifactVersions.id, input.versionId),
      eq(chatArtifactVersions.artifactId, input.artifactId),
    ),
  });

  if (!targetVersion) {
    throw new Error('Version not found');
  }

  const res = await updateChatArtifactWithVersion({
    artifactId: input.artifactId,
    title: targetVersion.title,
    kind: targetVersion.kind as ArtifactKind,
    mode: (targetVersion.mode || 'general') as ArtifactMode,
    content: targetVersion.content,
    summary: `Reverted to v${targetVersion.versionNumber}`,
    author: 'user',
  });

  return {
    artifact: res.artifact,
    versionNumber: res.versionNumber,
  };
}

export async function getArtifactWithVersions(artifactId: string): Promise<{
  artifact: ChatArtifactRecord | null;
  versions: ChatArtifactVersionRecord[];
}> {
  ensureChatArtifactsTables();
  const row = await db.query.chatArtifacts.findFirst({
    where: eq(chatArtifacts.id, artifactId),
  });
  if (!row) {
    return { artifact: null, versions: [] };
  }
  const versions = await db.query.chatArtifactVersions.findMany({
    where: eq(chatArtifactVersions.artifactId, artifactId),
    orderBy: [desc(chatArtifactVersions.versionNumber)],
  });

  return {
    artifact: normalizeArtifactRow(row),
    versions: versions.map((v) => ({
      ...v,
      kind: v.kind as ArtifactKind,
      mode: (v.mode || 'general') as ArtifactMode,
      author: (v.author === 'user' ? 'user' : 'ai') as 'ai' | 'user',
    })),
  };
}

function normalizeArtifactRow(row: any): ChatArtifactRecord {
  let sources = row.sources;
  if (typeof sources === 'string') {
    try {
      sources = JSON.parse(sources);
    } catch {
      sources = [];
    }
  }
  let docxStyleConfig = row.docxStyleConfig;
  if (typeof docxStyleConfig === 'string') {
    try {
      docxStyleConfig = JSON.parse(docxStyleConfig);
    } catch {
      docxStyleConfig = {};
    }
  }

  return {
    ...row,
    kind: (row.kind || 'note') as ArtifactKind,
    mode: (row.mode || 'general') as ArtifactMode,
    targetFormat: row.targetFormat || null,
    sources: Array.isArray(sources) ? sources : [],
    docxStyleConfig: docxStyleConfig || {},
  };
}
