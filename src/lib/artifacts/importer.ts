import JSZip from 'jszip';
import { ArtifactKind, ArtifactMode } from '@/lib/types';

export interface ImportedArtifactPayload {
  title: string;
  kind: ArtifactKind;
  mode: ArtifactMode;
  language: string | null;
  targetFormat: string | null;
  content: string;
}

const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB
const MAX_ZIP_ENTRIES = 500;
const MAX_COMPRESSION_RATIO = 100;
const MAX_CONTENT_CHARS = 480000;

const CODE_EXT_LANG_MAP: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  py: 'python',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  css: 'css',
  rs: 'rust',
  go: 'go',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  php: 'php',
};

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num, 10);
      return Number.isFinite(code) && code > 0
        ? String.fromCodePoint(code)
        : '';
    });
}

function stripXmlTags(xmlFragment: string): string {
  return decodeXmlEntities(xmlFragment.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDocxDocumentXmlToMarkdown(rawXml: string): string {
  // Strip DOCTYPE / ENTITY declarations (XXE CWE-611 prevention)
  const xml = rawXml
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '');

  const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*)<\/w:body>/i);
  const body = bodyMatch ? bodyMatch[1] : xml;

  const blocks: string[] = [];
  let cursor = 0;

  // Walk top-level <w:tbl> and <w:p> elements sequentially
  const tokenRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(body)) !== null) {
    if (match.index < cursor) continue;
    const fragment = match[0];
    cursor = match.index + fragment.length;

    if (fragment.startsWith('<w:tbl')) {
      const rowMatches = fragment.match(/<w:tr\b[\s\S]*?<\/w:tr>/gi) || [];
      const tableRows: string[][] = [];
      for (const rowXml of rowMatches) {
        const cellMatches = rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/gi) || [];
        const cells = cellMatches.map((c) =>
          stripXmlTags(c).replace(/\|/g, '\\|'),
        );
        if (cells.length > 0) tableRows.push(cells);
      }

      if (tableRows.length > 0) {
        const colCount = Math.max(...tableRows.map((r) => r.length), 1);
        const pad = (r: string[]) =>
          Array.from({ length: colCount }, (_, i) => r[i] ?? '');
        const header = pad(tableRows[0]);
        const sep = Array.from({ length: colCount }, () => '---');
        const bodyRows = tableRows.slice(1).map(pad);
        const mdTable = [
          `| ${header.join(' | ')} |`,
          `| ${sep.join(' | ')} |`,
          ...bodyRows.map((r) => `| ${r.join(' | ')} |`),
        ].join('\n');
        blocks.push(mdTable);
      }
      continue;
    }

    // Paragraph extraction
    const styleMatch = fragment.match(/<w:pStyle\s+w:val="([^"]+)"/i);
    const styleVal = (styleMatch?.[1] || '').toLowerCase();

    const textRuns: string[] = [];
    const runRegex = /<w:r\b[\s\S]*?<\/w:r>/gi;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = runRegex.exec(fragment)) !== null) {
      const runXml = rMatch[0];
      const tMatches = runXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
      let runText = tMatches
        .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
        .join('');
      if (!runText) continue;

      const isBold = /<w:b(?:\s+w:val="(?:1|true)")?\s*\/>/i.test(runXml);
      const isItalic = /<w:i(?:\s+w:val="(?:1|true)")?\s*\/>/i.test(runXml);
      if (isBold && runText.trim()) {
        runText = `**${runText.trim()}**`;
      } else if (isItalic && runText.trim()) {
        runText = `*${runText.trim()}*`;
      }
      textRuns.push(runText);
    }

    const lineText = textRuns.join('').trim();
    if (!lineText) continue;

    if (styleVal.includes('heading1') || styleVal === 'title') {
      blocks.push(`# ${lineText.replace(/^\*\*|\*\*$/g, '')}`);
    } else if (styleVal.includes('heading2') || styleVal === 'subtitle') {
      blocks.push(`## ${lineText.replace(/^\*\*|\*\*$/g, '')}`);
    } else if (styleVal.includes('heading3')) {
      blocks.push(`### ${lineText.replace(/^\*\*|\*\*$/g, '')}`);
    } else {
      blocks.push(lineText);
    }
  }

  return blocks.join('\n\n').trim();
}

async function safelyExtractDocxMarkdown(buffer: Buffer): Promise<string> {
  // Verify ZIP magic bytes (PK\x03\x04)
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new Error('Invalid DOCX archive signature.');
  }

  const JSZipConstructor = (JSZip as any).default || JSZip;
  const zip: JSZip = await JSZipConstructor.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);

  if (entryNames.length === 0 || entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error('DOCX archive entry limit exceeded or empty.');
  }

  let totalUncompressed = 0;
  for (const name of entryNames) {
    // Path traversal (Zip Slip) check
    if (name.includes('..') || name.startsWith('/') || name.startsWith('\\')) {
      throw new Error('Unsafe archive entry path detected.');
    }

    // Macro / ActiveX rejection
    const lower = name.toLowerCase();
    if (
      lower.includes('vbaproject') ||
      lower.includes('activex') ||
      lower.endsWith('.bin')
    ) {
      throw new Error(
        'Macro-enabled or binary embedded documents are not allowed.',
      );
    }

    const entry = zip.files[name];
    if (entry.dir) continue;

    // Inspect uncompressed size metadata before reading
    const internalData = (entry as any)._data;
    const uncompressedSize =
      typeof internalData?.uncompressedSize === 'number'
        ? internalData.uncompressedSize
        : 0;

    if (uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('DOCX uncompressed entry exceeds safety limit.');
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('DOCX total uncompressed size exceeds safety limit.');
    }
  }

  if (
    buffer.length > 0 &&
    totalUncompressed / buffer.length > MAX_COMPRESSION_RATIO
  ) {
    throw new Error('Suspicious archive compression ratio detected.');
  }

  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Missing word/document.xml inside DOCX archive.');
  }

  const docBytes = await docEntry.async('uint8array');
  if (docBytes.byteLength > MAX_UNCOMPRESSED_BYTES) {
    throw new Error('DOCX document XML exceeds safety limit.');
  }

  const xmlText = Buffer.from(docBytes).toString('utf-8');
  return parseDocxDocumentXmlToMarkdown(xmlText);
}

function delimitedTextToMarkdownTable(text: string, delimiter: string): string {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return '';

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          current += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        out.push(current.trim().replace(/\|/g, '\\|'));
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim().replace(/\|/g, '\\|'));
    return out;
  };

  const rows = lines.slice(0, 2000).map(parseLine);
  const maxCols = Math.max(...rows.map((r) => r.length), 1);
  const pad = (r: string[]) =>
    Array.from({ length: maxCols }, (_, i) => r[i] ?? '');

  const header = pad(rows[0]);
  const sep = Array.from({ length: maxCols }, () => '---');
  const body = rows.slice(1).map(pad);

  return [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

/**
 * Validates and converts an uploaded file buffer into an editable ChatArtifact payload.
 */
export async function importFileToArtifact(params: {
  buffer: Buffer;
  filename: string;
  mimeType?: string;
  modeOverride?: ArtifactMode;
  titleOverride?: string;
}): Promise<ImportedArtifactPayload> {
  const { buffer, filename, modeOverride, titleOverride } = params;

  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.byteLength > MAX_IMPORT_BYTES) {
    throw new Error('File exceeds the 10 MB import limit.');
  }

  const safeName = (filename || 'imported-file')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .trim();
  const extMatch = safeName.match(/\.([a-z0-9]+)$/i);
  const ext = (extMatch?.[1] || '').toLowerCase();
  const baseTitle = (
    titleOverride ||
    safeName.replace(/\.[^.]+$/, '') ||
    'Imported Document'
  )
    .trim()
    .slice(0, 160);

  if (ext === 'doc' || ext === 'docm' || ext === 'xlsm' || ext === 'pptm') {
    throw new Error(
      `Unsupported or macro-enabled file format (.${ext}). Please use .docx, .md, .txt, .csv, .json, or code files.`,
    );
  }

  if (ext === 'docx') {
    const markdown = await safelyExtractDocxMarkdown(buffer);
    if (!markdown) {
      throw new Error('Could not extract readable text from DOCX file.');
    }
    return {
      title: baseTitle,
      kind: 'docx',
      mode: modeOverride || 'general',
      language: null,
      targetFormat: 'docx',
      content: markdown.slice(0, MAX_CONTENT_CHARS),
    };
  }

  const textContent = buffer.toString('utf-8').replace(/^\uFEFF/, '');
  if (!textContent.trim()) {
    throw new Error('Uploaded file contains no readable text.');
  }

  if (ext === 'csv' || ext === 'tsv') {
    const tableMd = delimitedTextToMarkdownTable(
      textContent,
      ext === 'tsv' ? '\t' : ',',
    );
    return {
      title: baseTitle,
      kind: 'table',
      mode: modeOverride || 'spreadsheet',
      language: null,
      targetFormat: ext,
      content: tableMd.slice(0, MAX_CONTENT_CHARS),
    };
  }

  if (ext === 'json' || ext === 'yaml' || ext === 'yml' || ext === 'xml') {
    return {
      title: baseTitle,
      kind: 'data',
      mode: modeOverride || 'general',
      language: ext === 'yml' ? 'yaml' : ext,
      targetFormat: ext === 'yml' ? 'yaml' : ext,
      content: textContent.slice(0, MAX_CONTENT_CHARS),
    };
  }

  if (ext === 'html' || ext === 'htm') {
    return {
      title: baseTitle,
      kind: 'html',
      mode: modeOverride || 'general',
      language: 'html',
      targetFormat: 'html',
      content: textContent.slice(0, MAX_CONTENT_CHARS),
    };
  }

  if (ext === 'svg' || ext === 'mmd') {
    return {
      title: baseTitle,
      kind: 'diagram',
      mode: modeOverride || 'general',
      language: ext === 'svg' ? 'svg' : 'mermaid',
      targetFormat: ext,
      content: textContent.slice(0, MAX_CONTENT_CHARS),
    };
  }

  if (CODE_EXT_LANG_MAP[ext]) {
    return {
      title: baseTitle,
      kind: 'code',
      mode: modeOverride || 'code',
      language: CODE_EXT_LANG_MAP[ext],
      targetFormat: 'code',
      content: textContent.slice(0, MAX_CONTENT_CHARS),
    };
  }

  if (ext === 'md' || ext === 'markdown' || ext === 'txt' || !ext) {
    return {
      title: baseTitle,
      kind: 'note',
      mode: modeOverride || 'general',
      language: null,
      targetFormat: ext === 'txt' ? 'txt' : 'md',
      content: textContent.slice(0, MAX_CONTENT_CHARS),
    };
  }

  throw new Error(`Unsupported file extension: .${ext}`);
}
