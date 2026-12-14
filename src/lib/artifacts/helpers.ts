import { ArtifactKind, ChatArtifactRecord } from '@/lib/types';

export interface ExtractedTableSheet {
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface DocumentStats {
  words: number;
  characters: number;
  lines: number;
  headings: number;
  tables: number;
  estimatedPages: number;
}

const NON_DECOMPOSING_LATIN_MAP: Record<string, string> = {
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ø: 'o',
  Ø: 'O',
  ß: 'ss',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  þ: 'th',
  Þ: 'TH',
};

/**
 * Transliterates common Latin characters (including non-decomposing letters like ł/ø/ß)
 * into their ASCII equivalents and strips combining diacritic marks.
 */
export function transliterateToAscii(input: string): string {
  return (input || '')
    .replace(/[łŁđĐøØßæÆœŒþÞ]/g, (ch) => NON_DECOMPOSING_LATIN_MAP[ch] || ch)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Generates a URL- and mention-safe slug from an artifact title.
 */
export function slugifyArtifactTitle(title: string): string {
  const normalized = transliterateToAscii(title || 'artifact')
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
  const lang = (language || '').toLowerCase();
  switch (kind) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'spreadsheet':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'presentation':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'pdf':
      return 'application/pdf';
    case 'html':
      return 'text/html';
    case 'table':
      return 'text/csv';
    case 'diagram':
      return lang === 'svg' ? 'image/svg+xml' : 'text/plain';
    case 'data':
      if (lang === 'yaml' || lang === 'yml') return 'application/yaml';
      if (lang === 'xml') return 'application/xml';
      return 'application/json';
    case 'code': {
      if (lang === 'html') return 'text/html';
      if (lang === 'json') return 'application/json';
      if (lang === 'css') return 'text/css';
      if (lang === 'yaml' || lang === 'yml') return 'application/yaml';
      if (lang === 'xml') return 'application/xml';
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
  targetFormat?: string | null,
): string {
  const fmt = (targetFormat || '').toLowerCase().trim();
  if (
    fmt &&
    [
      'docx',
      'xlsx',
      'pptx',
      'html',
      'md',
      'txt',
      'csv',
      'tsv',
      'json',
      'yaml',
      'xml',
      'svg',
      'mmd',
    ].includes(fmt)
  ) {
    return fmt;
  }

  const lang = (language || '').toLowerCase();
  switch (kind) {
    case 'docx':
      return 'docx';
    case 'spreadsheet':
      return 'xlsx';
    case 'presentation':
      return 'pptx';
    case 'pdf':
      return 'html';
    case 'html':
      return 'html';
    case 'table':
      return 'csv';
    case 'diagram':
      return lang === 'svg' ? 'svg' : 'mmd';
    case 'data':
      if (lang === 'yaml' || lang === 'yml') return 'yaml';
      if (lang === 'xml') return 'xml';
      return 'json';
    case 'code': {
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
        xml: 'xml',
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
 * Builds an RFC 6266 / RFC 5987 Content-Disposition header strictly in printable ASCII
 * while preserving Unicode filenames (including Polish diacritics, CJK, emojis) via filename*.
 * Prevents Web Response ByteString errors (> 255) and header/CRLF injection.
 */
export function buildContentDispositionHeader(filename: string): string {
  const raw = (filename || 'artifact.txt')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/[/\\";]/g, '_')
    .trim();

  const dotIdx = raw.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
  const rawExt = dotIdx > 0 ? raw.slice(dotIdx + 1) : '';
  const cleanExt = rawExt.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

  const asciiBase =
    transliterateToAscii(rawBase)
      .replace(/[^A-Za-z0-9._ -]/g, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^[._\s-]+|[._\s-]+$/g, '')
      .slice(0, 100) || 'artifact';

  const asciiFilename = cleanExt ? `${asciiBase}.${cleanExt}` : asciiBase;

  const utf8Base = rawBase.trim().slice(0, 100) || 'artifact';
  const utf8Filename = cleanExt ? `${utf8Base}.${cleanExt}` : utf8Base;
  const encodedUtf8 = encodeURIComponent(utf8Filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in CSV/TSV cells.
 */
export function sanitizeDelimitedCell(cell: string, delimiter = ','): string {
  const trimmed = cell ?? '';
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (neutralized.includes(delimiter) || /[",\n\r\t]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in CSV cells.
 */
export function sanitizeCsvCell(cell: string): string {
  return sanitizeDelimitedCell(cell, ',');
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const cells = parseTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Extracts all Markdown tables (or JSON/CSV/TSV tabular payloads) as named sheets.
 * Ignores tables placed inside fenced code blocks.
 */
export function extractMarkdownTables(content: string): ExtractedTableSheet[] {
  const raw = stripThinkingFromArtifact(content || '');
  if (!raw) return [];

  const lines = raw.split('\n');
  const sheets: ExtractedTableSheet[] = [];
  let lastHeading = '';
  let inCodeBlock = false;
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      i++;
      continue;
    }

    if (inCodeBlock) {
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      lastHeading = headingMatch[1].trim();
      i++;
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      const blockLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim().startsWith('|') &&
        lines[i].trim().includes('|', 1)
      ) {
        blockLines.push(lines[i].trim());
        i++;
      }

      const dataRows: string[][] = [];
      let hasHeader = false;
      for (let r = 0; r < blockLines.length; r++) {
        if (isMarkdownTableSeparator(blockLines[r])) {
          if (r === 1) hasHeader = true;
          continue;
        }
        dataRows.push(parseTableCells(blockLines[r]));
      }

      if (dataRows.length > 0) {
        const maxCols = Math.max(...dataRows.map((r) => r.length), 1);
        const padRow = (r: string[]) =>
          Array.from({ length: maxCols }, (_, idx) => r[idx] ?? '');

        const headers = hasHeader
          ? padRow(dataRows[0])
          : Array.from({ length: maxCols }, (_, idx) => `Column ${idx + 1}`);
        const rows = (hasHeader ? dataRows.slice(1) : dataRows).map(padRow);

        sheets.push({
          sheetName: lastHeading || `Table ${sheets.length + 1}`,
          headers,
          rows,
        });
      }
      continue;
    }

    i++;
  }

  if (sheets.length > 0) {
    return sheets;
  }

  // Fallback: JSON array of objects
  const trimmedRaw = raw.trim();
  if (trimmedRaw.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmedRaw);
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        typeof parsed[0] === 'object'
      ) {
        const keySet = new Set<string>();
        parsed.forEach((item) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            Object.keys(item).forEach((k) => keySet.add(k));
          }
        });
        const headers = Array.from(keySet);
        if (headers.length > 0) {
          const rows = parsed.map((item) =>
            headers.map((h) => {
              const val = item?.[h];
              return val === null || val === undefined ? '' : String(val);
            }),
          );
          return [{ sheetName: 'Data', headers, rows }];
        }
      }
    } catch {}
  }

  // Fallback: raw CSV or TSV content
  const nonEmptyLines = trimmedRaw
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (nonEmptyLines.length >= 2) {
    const hasTab = nonEmptyLines[0].includes('\t');
    const hasComma = nonEmptyLines[0].includes(',');
    if (hasTab || hasComma) {
      const parsedRows = parseDelimitedText(trimmedRaw, hasTab ? '\t' : ',');
      if (parsedRows.length >= 2 && parsedRows[0].length >= 2) {
        const maxCols = Math.max(...parsedRows.map((r) => r.length), 1);
        const pad = (r: string[]) =>
          Array.from({ length: maxCols }, (_, idx) => r[idx] ?? '');
        return [
          {
            sheetName: 'Sheet 1',
            headers: pad(parsedRows[0]),
            rows: parsedRows.slice(1).map(pad),
          },
        ];
      }
    }
  }

  return [];
}

/**
 * Converts Markdown tables (or tabular data) inside content to RFC 4180 CSV with CWE-1236 protection.
 */
export function markdownTableToSafeCsv(content: string): string {
  return markdownTableToSafeDelimited(content, ',');
}

/**
 * Converts Markdown tables (or tabular data) inside content to TSV with CWE-1236 protection.
 */
export function markdownTableToSafeTsv(content: string): string {
  return markdownTableToSafeDelimited(content, '\t');
}

function markdownTableToSafeDelimited(
  content: string,
  delimiter: string,
): string {
  const tables = extractMarkdownTables(content);
  if (tables.length === 0) {
    const lines = (content || '').split('\n');
    return (
      '\uFEFF' +
      lines.map((line) => sanitizeDelimitedCell(line, delimiter)).join('\n')
    );
  }

  const parts: string[] = [];
  tables.forEach((tbl, idx) => {
    if (tables.length > 1) {
      parts.push(
        sanitizeDelimitedCell(
          `# ${tbl.sheetName || `Table ${idx + 1}`}`,
          delimiter,
        ),
      );
    }
    parts.push(
      tbl.headers
        .map((h) => sanitizeDelimitedCell(h, delimiter))
        .join(delimiter),
    );
    for (const row of tbl.rows) {
      parts.push(
        row.map((c) => sanitizeDelimitedCell(c, delimiter)).join(delimiter),
      );
    }
    if (idx < tables.length - 1) {
      parts.push('');
    }
  });

  return '\uFEFF' + parts.join('\n');
}

/**
 * Converts an artifact into structured JSON (either tabular records or structured document sections).
 */
export function contentToStructuredJson(
  artifact: Pick<
    ChatArtifactRecord,
    | 'title'
    | 'kind'
    | 'mode'
    | 'content'
    | 'currentVersion'
    | 'updatedAt'
    | 'sources'
  >,
): string {
  const raw = stripThinkingFromArtifact(artifact.content || '').trim();
  if (artifact.kind === 'data') {
    try {
      const parsed = JSON.parse(raw);
      return JSON.stringify(parsed, null, 2);
    } catch {}
  }

  const tables = extractMarkdownTables(raw);
  if (
    tables.length > 0 &&
    (artifact.kind === 'table' || artifact.kind === 'spreadsheet')
  ) {
    if (tables.length === 1) {
      const tbl = tables[0];
      const objects = tbl.rows.map((row) => {
        const obj: Record<string, string> = {};
        tbl.headers.forEach((h, idx) => {
          obj[h || `col_${idx + 1}`] = row[idx] ?? '';
        });
        return obj;
      });
      return JSON.stringify(objects, null, 2);
    }
    return JSON.stringify(
      {
        title: artifact.title,
        sheets: tables.map((tbl) => ({
          name: tbl.sheetName,
          records: tbl.rows.map((row) => {
            const obj: Record<string, string> = {};
            tbl.headers.forEach((h, idx) => {
              obj[h || `col_${idx + 1}`] = row[idx] ?? '';
            });
            return obj;
          }),
        })),
      },
      null,
      2,
    );
  }

  // Extract document sections from headings
  const sections: Array<{ heading: string; level: number; body: string }> = [];
  let current: { heading: string; level: number; lines: string[] } = {
    heading: artifact.title,
    level: 1,
    lines: [],
  };
  for (const line of raw.split('\n')) {
    const m = line.trim().match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      if (current.lines.join('\n').trim()) {
        sections.push({
          heading: current.heading,
          level: current.level,
          body: current.lines.join('\n').trim(),
        });
      }
      current = { heading: m[2].trim(), level: m[1].length, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.join('\n').trim()) {
    sections.push({
      heading: current.heading,
      level: current.level,
      body: current.lines.join('\n').trim(),
    });
  }

  return JSON.stringify(
    {
      title: artifact.title,
      kind: artifact.kind,
      mode: artifact.mode || 'general',
      version: artifact.currentVersion,
      updatedAt: artifact.updatedAt,
      sections,
      tables: tables.map((t) => ({
        name: t.sheetName,
        headers: t.headers,
        rows: t.rows,
      })),
      sources: Array.isArray(artifact.sources) ? artifact.sources : [],
    },
    null,
    2,
  );
}

/**
 * Injects a strict Content-Security-Policy meta tag into untrusted HTML/SVG for sandboxed iframe previews.
 */
export function sanitizeHtmlForSandbox(rawHtml: string, isSvg = false): string {
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:;">`;
  const trimmed = (rawHtml || '').trim();

  if (isSvg) {
    return `<!doctype html><html><head><meta charset="utf-8">${cspMeta}<style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#ffffff;overflow:auto;}</style></head><body>${trimmed}</body></html>`;
  }

  if (/<head\b[^>]*>/i.test(trimmed)) {
    return trimmed.replace(/<head\b([^>]*)>/i, `<head$1>${cspMeta}`);
  }
  if (/<html\b[^>]*>/i.test(trimmed)) {
    return trimmed.replace(
      /<html\b([^>]*)>/i,
      `<html$1><head>${cspMeta}</head>`,
    );
  }
  return `<!doctype html><html><head><meta charset="utf-8">${cspMeta}</head><body>${trimmed}</body></html>`;
}

/**
 * Computes lightweight document metrics (word count, tables, estimated pages).
 */
export function computeDocumentStats(content: string): DocumentStats {
  const clean = stripThinkingFromArtifact(content || '');
  if (!clean) {
    return {
      words: 0,
      characters: 0,
      lines: 0,
      headings: 0,
      tables: 0,
      estimatedPages: 1,
    };
  }
  const words = clean.trim().split(/\s+/).filter(Boolean).length;
  const lines = clean.split('\n');
  const headings = lines.filter((l) => /^#{1,4}\s+/.test(l.trim())).length;
  const tables = extractMarkdownTables(clean).length;
  const estimatedPages = Math.max(1, Math.ceil(words / 400));

  return {
    words,
    characters: clean.length,
    lines: lines.length,
    headings,
    tables,
    estimatedPages,
  };
}

/**
 * Strips model reasoning tags from artifact text before display or export.
 */
export function stripThinkingFromArtifact(content: string): string {
  if (!content) return '';
  return content
    .replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '')
    .trim();
}
