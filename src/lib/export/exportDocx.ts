import JSZip from 'jszip';

export interface DocxSectionItem {
  title: string;
  subtitle?: string;
  date?: string;
  content: string; // Plain text or markdown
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
}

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
  return md
    .replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '')
    .trim();
};

/**
 * Parses inline markdown formatting (**bold**, *italic*, `code`, [text](url), ~~strike~~)
 * into OpenXML <w:r> runs.
 */
const renderInlineRuns = (
  text: string,
  baseProps: { color?: string; sz?: string; bold?: boolean; italic?: boolean } = {},
): string => {
  const color = baseProps.color || '2B2520';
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
            <w:shd w:val="clear" w:color="auto" w:fill="F3EFE9"/>
            <w:color w:val="7C2D12"/>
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
          <w:rPr>${baseBold}${baseItalic}<w:strike/><w:color w:val="78716C"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(inner)}</w:t>
        </w:r>
      `);
    } else if (match[2] && match[3]) {
      const label = match[2];
      const url = match[3];
      runs.push(`
        <w:r>
          <w:rPr>${baseBold}${baseItalic}<w:u w:val="single"/><w:color w:val="B8864D"/><w:sz w:val="${sz}"/></w:rPr>
          <w:t xml:space="preserve">${escapeXml(label)}</w:t>
        </w:r>
        <w:r>
          <w:rPr><w:color w:val="8A7E72"/><w:sz w:val="18"/></w:rPr>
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

const renderDocxTable = (tableLines: string[]): string => {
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
          const fill = isHeaderRow ? 'F3ECE2' : rIdx % 2 === 1 ? 'FAF8F5' : 'FFFFFF';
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
                ${renderInlineRuns(val, {
                  bold: isHeaderRow,
                  color: isHeaderRow ? '1A1510' : '2B2520',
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
          <w:top w:val="single" w:sz="6" w:space="0" w:color="D6CEC3"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="D6CEC3"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="D6CEC3"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="D6CEC3"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5DFD6"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5DFD6"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>${gridCols}</w:tblGrid>
      ${rowXml}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr></w:p>
  `;
};

/**
 * Creates OpenXML content for paragraphs from a markdown/text string.
 */
const markdownToDocxParagraphs = (rawContent: string): string => {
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
              <w:left w:val="single" w:sz="18" w:space="8" w:color="B8864D"/>
            </w:pBdr>
            <w:shd w:val="clear" w:color="auto" w:fill="F5F3EF"/>
            <w:ind w:left="360" w:right="360"/>
            <w:spacing w:before="60" w:after="60" w:line="240" w:lineRule="auto"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>
              <w:color w:val="2D251D"/>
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

    // Code block toggle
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

    // Markdown table block
    if (isTableRowLine(trimmed)) {
      const tableLines: string[] = [trimmed];
      while (i + 1 < lines.length && isTableRowLine(lines[i + 1].trim())) {
        i++;
        tableLines.push(lines[i].trim());
      }
      paragraphs.push(renderDocxTable(tableLines));
      continue;
    }

    // Empty lines create spaced separation
    if (!trimmed) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:spacing w:before="100" w:after="100"/>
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
            <w:spacing w:before="360" w:after="160"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^#\s+/, ''), { bold: true, color: '1A1510', sz: '34' })}
        </w:p>
      `);
      continue;
    }

    if (trimmed.startsWith('## ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading2"/>
            <w:spacing w:before="280" w:after="120"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^##\s+/, ''), { bold: true, color: 'B8864D', sz: '28' })}
        </w:p>
      `);
      continue;
    }

    if (trimmed.startsWith('### ')) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Heading3"/>
            <w:spacing w:before="200" w:after="80"/>
          </w:pPr>
          ${renderInlineRuns(trimmed.replace(/^###\s+/, ''), { bold: true, color: '332C24', sz: '24' })}
        </w:p>
      `);
      continue;
    }

    // Blockquotes
    if (trimmed.startsWith('> ')) {
      const quoteText = trimmed.replace(/^>\s*/, '');
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pBdr>
              <w:left w:val="single" w:sz="24" w:space="12" w:color="B8864D"/>
            </w:pBdr>
            <w:ind w:left="400"/>
            <w:spacing w:before="120" w:after="120"/>
          </w:pPr>
          ${renderInlineRuns(quoteText, { italic: true, color: '574B3E', sz: '22' })}
        </w:p>
      `);
      continue;
    }

    // Horizontal Rule
    if (/^(\*\*\*|---|___)$/.test(trimmed)) {
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:pBdr>
              <w:bottom w:val="single" w:sz="8" w:space="12" w:color="E0D9D0"/>
            </w:pBdr>
            <w:spacing w:before="200" w:after="200"/>
          </w:pPr>
        </w:p>
      `);
      continue;
    }

    // List item (bullet or numbered)
    const isBullet = /^[-*+]\s+/.test(trimmed);
    const isNumbered = /^\d+\.\s+/.test(trimmed);

    if (isBullet || isNumbered) {
      const listContent = trimmed.replace(/^([-*+]|\d+\.)\s+/, '');
      paragraphs.push(`
        <w:p>
          <w:pPr>
            <w:ind w:left="480" w:hanging="240"/>
            <w:spacing w:before="60" w:after="60"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:b/>
              <w:color w:val="B8864D"/>
            </w:rPr>
            <w:t xml:space="preserve">${isBullet ? '•   ' : trimmed.match(/^\d+\./)?.[0] + '  '}</w:t>
          </w:r>
          ${renderInlineRuns(listContent, { color: '2B2520', sz: '22' })}
        </w:p>
      `);
      continue;
    }

    // Standard paragraph with inline formatting
    paragraphs.push(`
      <w:p>
        <w:pPr>
          <w:spacing w:before="80" w:after="80" w:line="276" w:lineRule="auto"/>
        </w:pPr>
        ${renderInlineRuns(trimmed, { color: '2B2520', sz: '22' })}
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
  } = options;

  const zip = new JSZip();

  // 1. [Content_Types].xml
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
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

  // 3. docProps/core.xml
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

  // 4. word/styles.xml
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
      <w:color w:val="1A1510"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="28"/>
      <w:color w:val="B8864D"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="24"/>
      <w:color w:val="332C24"/>
    </w:rPr>
  </w:style>
</w:styles>`,
  );

  // 5. word/document.xml
  const bodyXmlParts: string[] = [];

  // Document Cover / Master Header
  bodyXmlParts.push(`
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading1"/>
        <w:spacing w:before="240" w:after="120"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:b/>
          <w:color w:val="B8864D"/>
          <w:sz w:val="42"/>
        </w:rPr>
        <w:t>${escapeXml(documentTitle)}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr>
        <w:spacing w:before="60" w:after="300"/>
        <w:pBdr>
          <w:bottom w:val="single" w:sz="12" w:space="14" w:color="B8864D"/>
        </w:pBdr>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:i/>
          <w:color w:val="78716C"/>
          <w:sz w:val="20"/>
        </w:rPr>
        <w:t>${escapeXml(
          singleDocumentMode
            ? `Vane - Community • ${new Date().toLocaleDateString()}`
            : `Vane - Community • ${new Date().toLocaleDateString()} • Items: ${sections.length}`,
        )}</w:t>
      </w:r>
    </w:p>
  `);

  // Iterate over individual sections / items
  for (let idx = 0; idx < sections.length; idx++) {
    const section = sections[idx];

    // If not first section, insert page break for clean separation
    if (idx > 0) {
      bodyXmlParts.push(`
        <w:p>
          <w:r>
            <w:br w:type="page"/>
          </w:r>
        </w:p>
      `);
    }

    // Section Title (skipped in single-document artifact mode when redundant with cover title)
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
              <w:color w:val="B8864D"/>
              <w:sz w:val="30"/>
            </w:rPr>
            <w:t>${singleDocumentMode ? escapeXml(section.title) : `[${idx + 1}] ${escapeXml(section.title)}`}</w:t>
          </w:r>
        </w:p>
      `);
    }

    // Metadata line if present and enabled
    if (includeMetadata && (section.date || section.subtitle)) {
      const metaText = [section.date, section.subtitle].filter(Boolean).join(' • ');
      bodyXmlParts.push(`
        <w:p>
          <w:pPr>
            <w:spacing w:before="40" w:after="160"/>
          </w:pPr>
          <w:r>
            <w:rPr>
              <w:color w:val="8A7E72"/>
              <w:sz w:val="18"/>
            </w:rPr>
            <w:t>${escapeXml(metaText)}</w:t>
          </w:r>
        </w:p>
      `);
    }

    // Main section paragraphs
    bodyXmlParts.push(markdownToDocxParagraphs(section.content));

    // Optional Sources & References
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
              <w:color w:val="78716C"/>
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
                <w:color w:val="B8864D"/>
              </w:rPr>
              <w:t>[${sIdx + 1}] </w:t>
            </w:r>
            <w:r>
              <w:rPr>
                <w:color w:val="2D251D"/>
                <w:u w:val="single"/>
              </w:rPr>
              <w:t>${escapeXml(srcTitle)}</w:t>
            </w:r>
            ${src.url ? `
              <w:r>
                <w:rPr>
                  <w:color w:val="8A7E72"/>
                  <w:sz w:val="18"/>
                </w:rPr>
                <w:t xml:space="preserve"> (${escapeXml(src.url)})</w:t>
              </w:r>
            ` : ''}
          </w:p>
        `);
      }
    }
  }

  const pageWidth = pageSize === 'LETTER' ? 12240 : 11906;
  const pageHeight = pageSize === 'LETTER' ? 15840 : 16838;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXmlParts.join('\n')}
    <w:sectPr>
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
export async function generateDocxBlob(options: DocxExportOptions): Promise<Blob> {
  const zip = await buildDocxZip(options);
  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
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

