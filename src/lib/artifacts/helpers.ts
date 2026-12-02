import { ArtifactKind } from '@/lib/types';

/**
 * Generates a URL- and mention-safe slug from an artifact title.
 */
export function slugifyArtifactTitle(title: string): string {
  const normalized = (title || 'artifact')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return normalized || 'artifact';
}

/**
 * Resolves the canonical MIME type for an artifact kind and optional language.
 */
export function getMimeTypeForArtifact(
  kind: ArtifactKind,
  language?: string | null,
): string {
  switch (kind) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'table':
      return 'text/csv';
    case 'diagram':
      return language === 'svg' ? 'image/svg+xml' : 'text/plain';
    case 'code': {
      const lang = (language || '').toLowerCase();
      if (lang === 'html') return 'text/html';
      if (lang === 'json') return 'application/json';
      if (lang === 'css') return 'text/css';
      return 'text/plain';
    }
    case 'note':
    default:
      return 'text/markdown';
  }
}

/**
 * Resolves the default download file extension for an artifact.
 */
export function getDefaultExtensionForArtifact(
  kind: ArtifactKind,
  language?: string | null,
): string {
  switch (kind) {
    case 'docx':
      return 'docx';
    case 'table':
      return 'csv';
    case 'diagram':
      return language === 'svg' ? 'svg' : 'mmd';
    case 'code': {
      const lang = (language || '').toLowerCase();
      const map: Record<string, string> = {
        typescript: 'ts',
        ts: 'ts',
        tsx: 'tsx',
        javascript: 'js',
        js: 'js',
        jsx: 'jsx',
        python: 'py',
        py: 'py',
        html: 'html',
        css: 'css',
        json: 'json',
        sql: 'sql',
        bash: 'sh',
        sh: 'sh',
        yaml: 'yaml',
        yml: 'yml',
        rust: 'rs',
        go: 'go',
        java: 'java',
        cpp: 'cpp',
        c: 'c',
        php: 'php',
      };
      return map[lang] || 'txt';
    }
    case 'note':
    default:
      return 'md';
  }
}

/**
 * Sanitizes a download filename to prevent path traversal and invalid characters.
 */
export function sanitizeArtifactFilename(title: string, ext: string): string {
  const base = (title || 'artifact')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\.{2,}/g, '_')
    .trim()
    .slice(0, 100);
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'txt';
  return `${base || 'artifact'}.${cleanExt}`;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in CSV cells.
 */
export function sanitizeCsvCell(cell: string): string {
  const trimmed = cell ?? '';
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Converts a Markdown table inside content to RFC 4180 CSV with CWE-1236 protection.
 */
export function markdownTableToSafeCsv(content: string): string {
  const lines = (content || '').split('\n');
  const tableLines = lines.filter((l) => l.trim().startsWith('|'));
  if (tableLines.length === 0) {
    return content;
  }

  const csvRows: string[] = [];
  for (const line of tableLines) {
    const trimmed = line.trim();
    const rawCells = trimmed
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

    const isSeparator = rawCells.every((c) => /^:?-{2,}:?$/.test(c));
    if (isSeparator) continue;

    csvRows.push(rawCells.map(sanitizeCsvCell).join(','));
  }

  return '\uFEFF' + csvRows.join('\n');
}

/**
 * Strips model reasoning tags from artifact text before display or export.
 */
export function stripThinkingFromArtifact(content: string): string {
  if (!content) return '';
  return content.replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '').trim();
}
