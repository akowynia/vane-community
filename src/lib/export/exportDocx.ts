import JSZip from 'jszip';
import { ArtifactDocumentTheme } from '@/lib/types';

export interface DocxSectionItem {
  title: string;
  subtitle?: string;
  date?: string;
  content: string;
  sources?: Array<{
    title?: string;
    url?: string;
    snippet?: string;
  }>;
  metadata?: Record<string, any>;
}

export interface DocxExportOptions {
  documentTitle: string;
  sections: DocxSectionItem[];
  includeSources?: boolean;
  includeMetadata?: boolean;
  author?: string;
  creator?: string;
  pageSize?: 'A4' | 'LETTER';
  singleDocumentMode?: boolean;
  theme?: ArtifactDocumentTheme;
  includeCover?: boolean;
  includeToc?: boolean;
  includePageNumbers?: boolean;
  documentTypeLabel?: string;
  organization?: string;
  documentNumber?: string;
  reportingPeriod?: string;
}

interface DocxPalette {
  accent: string;
  heading1: string;
  heading2: string;
  heading3: string;
  body: string;
  muted: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  tableZebra: string;
  tableBorder: string;
  codeBg: string;
  codeText: string;
  quoteBg: string;
}

const DOCX_THEMES: Record<ArtifactDocumentTheme, DocxPalette> = {
  vane: {
    accent: 'B8864D',
    heading1: '1A1510',
    heading2: 'B8864D',
    heading3: '332C24',
    body: '2B2520',
    muted: '78716C',
    tableHeaderBg: 'F3ECE2',
    tableHeaderText: '1A1510',
    tableZebra: 'FAF8F5',
    tableBorder: 'D6CEC3',
    codeBg: 'F5F3EF',
    codeText: '7C2D12',
    quoteBg: 'FAF7F2',
  },
  corporate: {
    accent: '1E3A5F',
    heading1: '0F172A',
    heading2: '1E3A5F',
    heading3: '334155',
    body: '1E293B',
    muted: '64748B',
    tableHeaderBg: '1E3A5F',
    tableHeaderText: 'FFFFFF',
    tableZebra: 'F8FAFC',
    tableBorder: 'CBD5E1',
    codeBg: 'F1F5F9',
    codeText: '0F172A',
    quoteBg: 'F1F5F9',
  },
  academic: {
    accent: '7F1D1D',
    heading1: '111827',
    heading2: '7F1D1D',
    heading3: '374151',
    body: '1F2937',
    muted: '6B7280',
    tableHeaderBg: 'F3F4F6',
    tableHeaderText: '111827',
    tableZebra: 'F9FAFB',
    tableBorder: 'D1D5DB',
    codeBg: 'F3F4F6',
    codeText: '1F2937',
    quoteBg: 'FEF2F2',
  },
  minimal: {
    accent: '111827',
    heading1: '111827',
    heading2: '1F2937',
    heading3: '374151',
    body: '1F2937',
    muted: '6B7280',
    tableHeaderBg: 'F3F4F6',
    tableHeaderText: '111827',
    tableZebra: 'FAFAFA',
    tableBorder: 'E5E7EB',
    codeBg: 'F4F4F5',
    codeText: '18181B',
    quoteBg: 'F9FAFB',
  },
};

const CALLOUT_STYLES: Record<
  string,
  { border: string; bg: string; labelColor: string; title: string }
> = {
  NOTE: {
    border: '2563EB',
    bg: 'EFF6FF',
    labelColor: '1D4ED8',
    title: 'NOTE',
  },
  TIP: {
    border: '059669',
    bg: 'ECFDF5',
    labelColor: '047857',
    title: 'TIP',
  },
  IMPORTANT: {
    border: '7C3AED',
    bg: 'F5F3FF',
    labelColor: '6D28D9',
    title: 'IMPORTANT',
  },
  WARNING: {
    border: 'D97706',
    bg: 'FFFBEB',
    labelColor: 'B45309',
    title: 'WARNING',
  },
  CAUTION: {
    border: 'DC2626',
    bg: 'FEF2F2',
    labelColor: 'B91C1C',
    title: 'CAUTION',
  },
};

const escapeXml = (str: any): string => {
  if (str === null || str === undefined) return '';
  const text = typeof str === 'string' ? str : String(str);
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

const cleanMarkdownForDocx = (md: string): string => {
  if (!md) return '';
  return md.replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '').trim();
};

const renderInlineRuns = (
  text: string,
  palette: DocxPalette,
  baseProps: {
    color?: string;
    sz?: string;
    bold?: boolean;
    italic?: boolean;
  } = {},
): string => {
  const color = baseProps.color || palette.body;
  const sz = baseProps.sz || '22';
  const baseBold = baseProps.bold ? '<w:b/>' : '';
  const baseItalic = baseProps.italic ? '<w:i/>' : '';

  const tokenRegex =
    /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_|~~[^~]+~~|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;

  const runs: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index);
      runs.push(`
        <w:r>
          <w:rPr>${baseBold}${baseItalic}<w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(plain)}</w:t>
        </w:r>
      `);
    }

    const token = match[0];
    if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      const inner = token.slice(2, -2);
      runs.push(`
        <w:r>
          <w:rPr><w:b/>${baseItalic}<w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(inner)}</w:t>
        </w:r>
      `);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      runs.push(`
        <w:r>
          <w:rPr>
            <w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${palette.codeBg}"/>
            <w:color w:val="${palette.codeText}"/>
            <w:sz w:val="${Math.max(16, Number(sz) - 2)}"/>
          </w:rPr>
          <w:t xml:space="preserve">${escapeXml(inner)}</w:t>
        </w:r>
      `);
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      const inner = token.slice(1, -1);
      runs.push(`
        <w:r>
          <w:rPr>${baseBold}<w:i/><w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(inner)}</w:t>
        </w:r>
      `);
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      const inner = token.slice(2, -2);
      runs.push(`
        <w:r>
          <w:rPr>${baseBold}${baseItalic}<w:strike/><w:color w:val="${palette.muted}"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(inner)}</w:t>
        </w:r>
      `);
    } else if (match[2] && match[3]) {
      const label = match[2];
      const url = match[3];
      runs.push(`
        <w:r>
          <w:rPr>${baseBold}${baseItalic}<w:u w:val="single"/><w:color w:val="${palette.accent}"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(label)}</w:t>
        </w:r>
        <w:r>
          <w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="18"/></w:rPr>
          <w:t xml:space="preserve"> (${escapeXml(url)})</w:t>
        </w:r>
      `);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    const trailing = text.slice(lastIndex);
    runs.push(`
      <w:r>
        <w:rPr>${baseBold}${baseItalic}<w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr>
        <w:t xml:space="preserve">${escapeXml(trailing)}</w:t>
      </w:r>
    `);
  }

  if (runs.length === 0) {
    return `<w:r><w:t></w:t></w:r>`;
  }

  return runs.join('');
};

const isTableRowLine = (line: string): boolean => {
  const t = line.trim();
  return t.startsWith('|') && t.includes('|', 1);
};

const isTableSeparatorLine = (line: string): boolean => {
  const t = line.trim();
  if (!t.startsWith('|')) return false;
  const cells = t
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
};

const parseTableRowCells = (line: string): string[] => {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
};

const renderDocxTable = (
  tableLines: string[],
  palette: DocxPalette,
): string => {
  if (tableLines.length === 0) return '';
  const rows: string[][] = [];
  let hasHeader = false;

  for (let i = 0; i < tableLines.length; i++) {
    if (i === 1 && isTableSeparatorLine(tableLines[i])) {
      hasHeader = true;
      continue;
    }
    if (isTableSeparatorLine(tableLines[i])) {
      continue;
    }
    rows.push(parseTableRowCells(tableLines[i]));
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  const totalWidthDxa = 9026;
  const colWidth = Math.floor(totalWidthDxa / colCount);

  const gridCols = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidth}"/>`)
    .join('');

  const rowXml = rows
    .map((cells, rIdx) => {
      const isHeaderRow = hasHeader && rIdx === 0;
      const cellXml = Array.from({ length: colCount })
        .map((_, cIdx) => {
          const val = cells[cIdx] ?? '';
          const fill = isHeaderRow
            ? palette.tableHeaderBg
            : rIdx % 2 === 1
              ? palette.tableZebra
              : 'FFFFFF';
          return `
            <w:tc>
              <w:tcPr>
                <w:tcW w:w="${colWidth}" w:type="dxa"/>
                <w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>
                <w:tcMar>
                  <w:top w:w="90" w:type="dxa"/>
                  <w:left w:w="120" w:type="dxa"/>
                  <w:bottom w:w="90" w:type="dxa"/>
                  <w:right w:w="120" w:type="dxa"/>
                </w:tcMar>
              </w:tcPr>
              <w:p>
                <w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>
                ${renderInlineRuns(val, palette, {
                  bold: isHeaderRow,
                  color: isHeaderRow ? palette.tableHeaderText : palette.body,
                  sz: '20',
                })}
              </w:p>
            </w:tc>
          `;
        })
        .join('');
      return `<w:tr>${cellXml}</w:tr>`;
    })
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${totalWidthDxa}" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${palette.tableBorder}"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${palette.tableBorder}"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>${gridCols}</w:tblGrid>
      ${rowXml}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr></w:p>
  `;
};

const renderFormalMetadataCard = (
  options: DocxExportOptions,
  palette: DocxPalette,
): string => {
  const rows: Array<[string, string]> = [];
  if (options.documentTypeLabel) {
    rows.push(['Document Type', options.documentTypeLabel]);
  }
  if (options.documentNumber) {
    rows.push(['Document ID', options.documentNumber]);
  }
  if (options.reportingPeriod) {
    rows.push(['Reporting Period', options.reportingPeriod]);
  }
  if (options.organization) {
    rows.push(['Organization', options.organization]);
  }
  if (options.author) {
    rows.push(['Author', options.author]);
  }
  rows.push(['Generated Date', new Date().toLocaleDateString()]);

  if (rows.length === 0) return '';

  const labelColW = 2800;
  const valColW = 6226;

  const rowsXml = rows
    .map(
      ([label, value], idx) => `
      <w:tr>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${labelColW}" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${palette.tableZebra}"/>
            <w:tcMar><w:top w:w="70" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${palette.muted}"/><w:sz w:val="19"/></w:rPr><w:t>${escapeXml(label)}</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${valColW}" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${idx % 2 === 0 ? 'FFFFFF' : palette.tableZebra}"/>
            <w:tcMar><w:top w:w="70" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>
            <w:r><w:rPr><w:color w:val="${palette.body}"/><w:sz w:val="20"/></w:rPr><w:t>${escapeXml(value)}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>`,
    )
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9026" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="8" w:space="0" w:color="${palette.accent}"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="${palette.tableBorder}"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${palette.tableBorder}"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${palette.tableBorder}"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid><w:gridCol w:w="${labelColW}"/><w:gridCol w:w="${valColW}"/></w:tblGrid>
      ${rowsXml}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr></w:p>
  `;
};

const renderTocBlock = (
  sections: DocxSectionItem[],
  palette: DocxPalette,
): string => {
  const headings: Array<{ level: number; text: string }> = [];
  let inCode = false;

  for (const sec of sections) {
    const lines = cleanMarkdownForDocx(sec.content || '').split('\n');
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('```')) {
        inCode = !inCode;
        continue;
      }
      if (inCode) continue;
      const m = t.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        headings.push({ level: m[1].length, text: m[2].trim() });
      }
    }
  }

  if (headings.length === 0) return '';

  const itemsXml = headings
    .slice(0, 40)
    .map((h) => {
      const indent = (h.level - 1) * 280;
      return `
        <w:p>
          <w:pPr>
            <w:ind w:left="${indent + 160}"/>
            <w:spacing w:before="30" w:after="30"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              ${h.level === 1 ? '<w:b/>' : ''}
              <w:color w:val="${h.level === 1 ? palette.heading1 : palette.body}"/>
              <w:sz w:val="${h.level === 1 ? '21' : '19'}"/>
            </w:rPr>
            <w:t>${escapeXml(h.text)}</w:t>
          </w:r>
        </w:p>`;
    })
    .join('');

  return `
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading2"/>
        <w:spacing w:before="180" w:after="80"/>
      </w:pPr>
      <w:r>
        <w:rPr><w:b/><w:color w:val="${palette.heading2}"/><w:sz w:val="26"/></w:rPr>
        <w:t>Table of Contents</w:t>
      </w:r>
    </w:p>
    ${itemsXml}
    <w:p>
      <w:pPr>
        <w:pBdr><w:bottom w:val="single" w:sz="6" w:space="10" w:color="${palette.tableBorder}"/></w:pBdr>
        <w:spacing w:before="80" w:after="180"/>
      </w:pPr>
    </w:p>
  `;
};

const markdownToDocxParagraphs = (
  rawContent: string,
  palette: DocxPalette,
): string => {
  const content = cleanMarkdownForDocx(rawContent);
  if (!content) {
    return '<w:p><w:r><w:t></w:t></w:r></w:p>';
  }

  const lines = content.split('\n');
  const paragraphs: string[] = [];
  let inCodeBlock = false;
  let codeBuffer: string[] = [];

  const flushCodeBuffer = () => {
    if (codeBuffer.length === 0) return;
    for (const codeLine of codeBuffer) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pBdr>
              <w:left w:val="single" w:sz="18" w:space="8" w:color="${palette.accent}"/>
            </w:pBdr>
            <w:shd w:val="clear" w:color="auto" w:fill="${palette.codeBg}"/>
            <w:ind w:left="360" w:right="360"/>
            <w:spacing w:before="60" w:after="60" w:line="240" w:lineRule="auto"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>
              <w:color w:val="${palette.body}"/>
              <w:sz w:val="19"/>
            </w:rPr>
            <w:t xml:space="preserve">${escapeXml(codeLine)}</w:t>
          </w:r>
        </w:p>
      `);
    }
    codeBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBuffer();
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(rawLine);
      continue;
    }

    if (isTableRowLine(trimmed)) {
      const tableLines: string[] = [trimmed];
      while (i + 1 < lines.length && isTableRowLine(lines[i + 1].trim())) {
        i++;
        tableLines.push(lines[i].trim());
      }
      paragraphs.push(renderDocxTable(tableLines, palette));
      continue;
    }

    if (!trimmed) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:spacing w:before="80" w:after="80"/>
          </w:pPr>
        </w:p>
      `);
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading1"/>
            <w:spacing w:before="340" w:after="140"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^#\s+/, ''), palette, { bold: true, color: palette.heading1, sz: '34' })}
        </w:p>
      `);
      continue;
    }

    if (trimmed.startsWith('## ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading2"/>
            <w:spacing w:before="260" w:after="110"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^##\s+/, ''), palette, { bold: true, color: palette.heading2, sz: '28' })}
        </w:p>
      `);
      continue;
    }

    if (trimmed.startsWith('### ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading3"/>
            <w:spacing w:before="190" w:after="80"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^###\s+/, ''), palette, { bold: true, color: palette.heading3, sz: '24' })}
        </w:p>
      `);
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:spacing w:before="140" w:after="60"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^####\s+/, ''), palette, { bold: true, color: palette.heading3, sz: '22' })}
        </w:p>
      `);
      continue;
    }

    // Blockquotes & GitHub Callouts
    if (trimmed.startsWith('>')) {
      const quoteText = trimmed.replace(/^>\s*/, '');
      const calloutMatch = quoteText.match(
        /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i,
      );
      if (calloutMatch) {
        const typeKey = calloutMatch[1].toUpperCase();
        const style = CALLOUT_STYLES[typeKey] || CALLOUT_STYLES.NOTE;
        const remainder = calloutMatch[2] || '';
        paragraphs.push(`
          <w:p>
            <w:pPr>
              <w:pBdr><w:left w:val="single" w:sz="24" w:space="12" w:color="${style.border}"/></w:pBdr>
              <w:shd w:val="clear" w:color="auto" w:fill="${style.bg}"/>
              <w:ind w:left="360" w:right="240"/>
              <w:spacing w:before="120" w:after="80"/>
            </w:pPr>
            <w:r>
              <w:rPr><w:b/><w:color w:val="${style.labelColor}"/><w:sz w:val="21"/></w:rPr>
              <w:t xml:space="preserve">${style.title}${remainder ? ': ' : ''}</w:t>
            </w:r>
            ${remainder ? renderInlineRuns(remainder, palette, { color: palette.body, sz: '21' }) : ''}
          </w:p>
        `);
      } else {
        paragraphs.push(`
          <w:p>
            <w:pPr>
              <w:pBdr><w:left w:val="single" w:sz="24" w:space="12" w:color="${palette.accent}"/></w:pBdr>
              <w:shd w:val="clear" w:color="auto" w:fill="${palette.quoteBg}"/>
              <w:ind w:left="400"/>
              <w:spacing w:before="100" w:after="100"/>
            </w:pPr>
            ${renderInlineRuns(quoteText, palette, { italic: true, color: palette.muted, sz: '22' })}
          </w:p>
        `);
      }
      continue;
    }

    // Horizontal Rule
    if (/^(\*\*\*|---|___)$/.test(trimmed)) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pBdr>
              <w:bottom w:val="single" w:sz="8" w:space="12" w:color="${palette.tableBorder}"/>
            </w:pBdr>
            <w:spacing w:before="180" w:after="180"/>
          </w:pPr>
        </w:p>
      `);
      continue;
    }

    // List item (supports nested indentation)
    const leadingSpaces = rawLine.length - rawLine.trimStart().length;
    const indentLevel = Math.min(3, Math.floor(leadingSpaces / 2));
    const isBullet = /^[-*+]\s+/.test(trimmed);
    const isNumbered = /^\d+\.\s+/.test(trimmed);

    if (isBullet || isNumbered) {
      const listContent = trimmed.replace(/^([-*+]|\d+\.)\s+/, '');
      const leftIndent = 480 + indentLevel * 320;
      const bulletChar = indentLevel > 0 ? '◦   ' : '•   ';
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:ind w:left="${leftIndent}" w:hanging="240"/>
            <w:spacing w:before="50" w:after="50"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:b/>
              <w:color w:val="${palette.accent}"/>
            </w:rPr>
            <w:t xml:space="preserve">${isBullet ? bulletChar : trimmed.match(/^\d+\./)?.[0] + '  '}</w:t>
          </w:r>
          ${renderInlineRuns(listContent, palette, { color: palette.body, sz: '22' })}
        </w:p>
      `);
      continue;
    }

    // Standard paragraph
    paragraphs.push(`
      <w:p>
        <w:pPr>
          <w:spacing w:before="80" w:after="80" w:line="276" w:lineRule="auto"/>
        </w:pPr>
        ${renderInlineRuns(trimmed, palette, { color: palette.body, sz: '22' })}
      </w:p>
    `);
  }

  flushCodeBuffer();
  return paragraphs.join('\n');
};

/**
 * Builds the complete OpenXML DOCX archive using JSZip.
 */
async function buildDocxZip(options: DocxExportOptions): Promise<JSZip> {
  const {
    documentTitle,
    sections,
    includeSources = true,
    includeMetadata = true,
    author = 'Artur Kowynia',
    pageSize = 'A4',
    singleDocumentMode = false,
    theme = 'vane',
    includeCover = false,
    includeToc = false,
    includePageNumbers = true,
  } = options;

  const palette = DOCX_THEMES[theme] || DOCX_THEMES.vane;
  const JSZipConstructor = (JSZip as any).default || JSZip;
  const zip = new JSZipConstructor();

  const headerOverride = includePageNumbers
    ? `\n  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>\n  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`
    : '';

  // 1. [Content_Types].xml
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${headerOverride}
</Types>`,
  );

  // 2. _rels/.rels
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
  );

  // 3. word/_rels/document.xml.rels
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${
    includePageNumbers
      ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`
      : ''
  }
</Relationships>`,
  );

  // 4. docProps/core.xml
  const nowIso = new Date().toISOString();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(documentTitle)}</dc:title>
  <dc:creator>${escapeXml(author)}</dc:creator>
  <cp:lastModifiedBy>${escapeXml(author)}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`,
  );

  // 5. word/styles.xml
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:lang w:val="en-US"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="34"/>
      <w:color w:val="${palette.heading1}"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="28"/>
      <w:color w:val="${palette.heading2}"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="24"/>
      <w:color w:val="${palette.heading3}"/>
    </w:rPr>
  </w:style>
</w:styles>`,
  );

  // 6. Optional Header & Footer with Page Numbers
  if (includePageNumbers) {
    zip.file(
      'word/header1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="right"/></w:pPr>
    <w:r>
      <w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="17"/></w:rPr>
      <w:t>${escapeXml(documentTitle)}${options.documentNumber ? ` • ${escapeXml(options.documentNumber)}` : ''}</w:t>
    </w:r>
  </w:p>
</w:hdr>`,
    );

    zip.file(
      'word/footer1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r>
    <w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="17"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
    <w:r><w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve"> / </w:t></w:r>
    <w:fldSimple w:instr="NUMPAGES"><w:r><w:rPr><w:color w:val="${palette.muted}"/><w:sz w:val="17"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
  </w:p>
</w:ftr>`,
    );
  }

  // 7. word/document.xml
  const bodyXmlParts: string[] = [];

  const hasFormalMeta = Boolean(
    options.documentTypeLabel ||
    options.documentNumber ||
    options.reportingPeriod ||
    options.organization,
  );

  // Document Cover / Master Header
  bodyXmlParts.push(`
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading1"/>
        <w:spacing w:before="${includeCover ? '960' : '240'}" w:after="120"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:b/>
          <w:color w:val="${palette.accent}"/>
          <w:sz w:val="${includeCover ? '52' : '42'}"/>
        </w:rPr>
        <w:t>${escapeXml(documentTitle)}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr>
        <w:spacing w:before="60" w:after="260"/>
        <w:pBdr>
          <w:bottom w:val="single" w:sz="12" w:space="14" w:color="${palette.accent}"/>
        </w:pBdr>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:i/>
          <w:color w:val="${palette.muted}"/>
          <w:sz w:val="20"/>
        </w:rPr>
        <w:t>${escapeXml(
          singleDocumentMode
            ? `${options.organization || 'Vane - Community'} • ${new Date().toLocaleDateString()}`
            : `Vane - Community • ${new Date().toLocaleDateString()} • Items: ${sections.length}`,
        )}</w:t>
      </w:r>
    </w:p>
  `);

  if (includeCover || (includeMetadata && hasFormalMeta)) {
    bodyXmlParts.push(renderFormalMetadataCard(options, palette));
  }

  if (includeToc) {
    bodyXmlParts.push(renderTocBlock(sections, palette));
  }

  if (includeCover) {
    bodyXmlParts.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
  }

  for (let idx = 0; idx < sections.length; idx++) {
    const section = sections[idx];

    if (idx > 0) {
      bodyXmlParts.push(`
        <w:p>
          <w:r>
            <w:br w:type="page"/>
          </w:r>
        </w:p>
      `);
    }

    if (!singleDocumentMode || idx > 0) {
      bodyXmlParts.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading2"/>
            <w:spacing w:before="240" w:after="100"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:b/>
              <w:color w:val="${palette.heading2}"/>
              <w:sz w:val="30"/>
            </w:rPr>
            <w:t>${singleDocumentMode ? escapeXml(section.title) : `[${idx + 1}] ${escapeXml(section.title)}`}</w:t>
          </w:r>
        </w:p>
      `);
    }

    if (includeMetadata && (section.date || section.subtitle)) {
      const metaText = [section.date, section.subtitle]
        .filter(Boolean)
        .join(' • ');
      bodyXmlParts.push(`
        <w:p>
          <w:pPr>
            <w:spacing w:before="40" w:after="160"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:color w:val="${palette.muted}"/>
              <w:sz w:val="18"/>
            </w:rPr>
            <w:t>${escapeXml(metaText)}</w:t>
          </w:r>
        </w:p>
      `);
    }

    bodyXmlParts.push(markdownToDocxParagraphs(section.content, palette));

    if (includeSources && section.sources && section.sources.length > 0) {
      bodyXmlParts.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading3"/>
            <w:spacing w:before="240" w:after="100"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:b/>
              <w:color w:val="${palette.muted}"/>
              <w:sz w:val="22"/>
            </w:rPr>
            <w:t>Sources and References (${section.sources.length})</w:t>
          </w:r>
        </w:p>
      `);

      for (let sIdx = 0; sIdx < section.sources.length; sIdx++) {
        const src = section.sources[sIdx];
        const srcTitle = src.title || src.url || `Source ${sIdx + 1}`;
        bodyXmlParts.push(`
          <w:p>
            <w:pPr>
              <w:ind w:left="360" w:hanging="240"/>
              <w:spacing w:before="40" w:after="40"/>
            </w:pPr>
            <w:r>
              <w:rPr>
                <w:b/>
                <w:color w:val="${palette.accent}"/>
              </w:rPr>
              <w:t>[${sIdx + 1}] </w:t>
            </w:r>
            <w:r>
              <w:rPr>
                <w:color w:val="${palette.body}"/>
                <w:u w:val="single"/>
              </w:rPr>
              <w:t>${escapeXml(srcTitle)}</w:t>
            </w:r>
            ${
              src.url
                ? `
              <w:r>
                <w:rPr>
                  <w:color w:val="${palette.muted}"/>
                  <w:sz w:val="18"/>
                </w:rPr>
                <w:t xml:space="preserve"> (${escapeXml(src.url)})</w:t>
              </w:r>
            `
                : ''
            }
          </w:p>
        `);
      }
    }
  }

  const pageWidth = pageSize === 'LETTER' ? 12240 : 11906;
  const pageHeight = pageSize === 'LETTER' ? 15840 : 16838;
  const headerFooterRefs = includePageNumbers
    ? `\n      <w:headerReference w:type="default" r:id="rId2"/>\n      <w:footerReference w:type="default" r:id="rId3"/>`
    : '';

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXmlParts.join('\n')}
    <w:sectPr>${headerFooterRefs}
      <w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', documentXml);
  return zip;
}

/**
 * Generates a browser-downloadable Blob for a DOCX document.
 */
export async function generateDocxBlob(
  options: DocxExportOptions,
): Promise<Blob> {
  const zip = await buildDocxZip(options);
  return await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Generates a Uint8Array buffer for server-side DOCX downloads.
 */
export async function generateDocxUint8Array(
  options: DocxExportOptions,
): Promise<Uint8Array> {
  const zip = await buildDocxZip(options);
  return await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
