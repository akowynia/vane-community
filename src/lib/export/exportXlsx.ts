import JSZip from 'jszip';
import { ArtifactDocumentTheme } from '@/lib/types';
import {
  ExtractedTableSheet,
  extractMarkdownTables,
  stripThinkingFromArtifact,
} from '@/lib/artifacts/helpers';

export interface XlsxExportOptions {
  documentTitle: string;
  content: string;
  sheets?: ExtractedTableSheet[];
  theme?: ArtifactDocumentTheme;
  author?: string;
  sources?: Array<{ title?: string; url?: string; snippet?: string }>;
}

const THEME_HEADER_COLORS: Record<ArtifactDocumentTheme, string> = {
  vane: 'B8864D',
  corporate: '1E3A5F',
  academic: '334155',
  minimal: '1F2937',
};

const xmlEscape = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'string' ? val : String(val);
  return str
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) for Excel cells.
 * Any string starting with =, +, -, @, \t, or \r is prefixed with ' unless
 * it is a safe standalone negative/positive number literal.
 */
function safeExcelCellValue(raw: string): {
  isNumber: boolean;
  value: string;
} {
  const trimmed = (raw ?? '').trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed) && trimmed.length <= 15) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return { isNumber: true, value: String(num) };
    }
  }
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return { isNumber: false, value: neutralized };
}

function columnIndexToLetter(index: number): string {
  let col = index + 1;
  let result = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    col = Math.floor((col - 1) / 26);
  }
  return result;
}

function sanitizeSheetName(rawName: string, used: Set<string>): string {
  const cleaned = (rawName || 'Sheet')
    .replace(/[:\\/?*\[\]\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '');

  const base = (cleaned || 'Sheet').slice(0, 31);
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
    counter++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function buildFallbackDocumentSheet(
  title: string,
  content: string,
): ExtractedTableSheet {
  const clean = stripThinkingFromArtifact(content || '');
  const lines = clean.split('\n');
  const rows: string[][] = [];
  let currentSection = title || 'Document';
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) {
      rows.push([currentSection, text.slice(0, 32000)]);
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.trim().match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentSection = headingMatch[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (rows.length === 0) {
    rows.push([title || 'Document', clean.slice(0, 32000)]);
  }

  return {
    sheetName: 'Document',
    headers: ['Section', 'Content'],
    rows,
  };
}

function buildWorksheetXml(sheet: ExtractedTableSheet): string {
  const allRows = [sheet.headers, ...sheet.rows];
  const colCount = Math.max(...allRows.map((r) => r.length), 1);

  const colWidths = Array.from({ length: colCount }, (_, colIdx) => {
    let maxLen = 12;
    for (let r = 0; r < Math.min(allRows.length, 200); r++) {
      const cellLen = (allRows[r]?.[colIdx] || '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    return Math.min(54, Math.max(12, maxLen + 4));
  });

  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`,
    )
    .join('');

  const rowsXml = allRows
    .map((row, rIdx) => {
      const excelRowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const styleId = isHeader ? '1' : rIdx % 2 === 1 ? '2' : '3';

      const cellsXml = Array.from({ length: colCount }, (_, cIdx) => {
        const ref = `${columnIndexToLetter(cIdx)}${excelRowNum}`;
        const rawCell = row[cIdx] ?? '';
        if (isHeader) {
          return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(rawCell)}</t></is></c>`;
        }
        const parsed = safeExcelCellValue(rawCell);
        if (parsed.isNumber) {
          return `<c r="${ref}" s="${styleId}" t="n"><v>${parsed.value}</v></c>`;
        }
        return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(parsed.value)}</t></is></c>`;
      }).join('');

      return `<row r="${excelRowNum}"${isHeader ? ' ht="24" customHeight="1"' : ''}>${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

/**
 * Builds a complete OpenXML (.xlsx) workbook archive using JSZip.
 */
async function buildXlsxZip(options: XlsxExportOptions): Promise<JSZip> {
  const {
    documentTitle,
    content,
    sheets: providedSheets,
    theme = 'corporate',
    author = 'Artur Kowynia',
    sources = [],
  } = options;

  let sheets =
    providedSheets && providedSheets.length > 0
      ? [...providedSheets]
      : extractMarkdownTables(content);

  if (sheets.length === 0) {
    sheets = [buildFallbackDocumentSheet(documentTitle, content)];
  }

  if (Array.isArray(sources) && sources.length > 0) {
    const sourceRows = sources.map((s, idx) => [
      String(idx + 1),
      s?.title || s?.url || `Source ${idx + 1}`,
      s?.url || '',
      (s?.snippet || '').slice(0, 500),
    ]);
    sheets.push({
      sheetName: 'Sources',
      headers: ['#', 'Title', 'URL', 'Excerpt'],
      rows: sourceRows,
    });
  }

  const usedNames = new Set<string>();
  const normalizedSheets = sheets.map((s) => ({
    ...s,
    sheetName: sanitizeSheetName(s.sheetName, usedNames),
  }));

  const headerBg = THEME_HEADER_COLORS[theme] || THEME_HEADER_COLORS.corporate;
  const JSZipConstructor = (JSZip as any).default || JSZip;
  const zip = new JSZipConstructor();

  const sheetContentTypeOverrides = normalizedSheets
    .map(
      (_, idx) =>
        `  <Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('\n');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
${sheetContentTypeOverrides}
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
  );

  const nowIso = new Date().toISOString();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEscape(documentTitle)}</dc:title>
  <dc:creator>${xmlEscape(author)}</dc:creator>
  <cp:lastModifiedBy>${xmlEscape(author)}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`,
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF${headerBg}"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8F6F2"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD6CEC3"/></left>
      <right style="thin"><color rgb="FFD6CEC3"/></right>
      <top style="thin"><color rgb="FFD6CEC3"/></top>
      <bottom style="thin"><color rgb="FFD6CEC3"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment vertical="top" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment vertical="top" wrapText="1"/>
    </xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`,
  );

  const sheetsEntries = normalizedSheets
    .map(
      (s, idx) =>
        `    <sheet name="${xmlEscape(s.sheetName)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`,
    )
    .join('\n');

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetsEntries}
  </sheets>
</workbook>`,
  );

  const workbookRels = [
    ...normalizedSheets.map(
      (_, idx) =>
        `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`,
    ),
    `  <Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ].join('\n');

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${workbookRels}
</Relationships>`,
  );

  normalizedSheets.forEach((sheet, idx) => {
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, buildWorksheetXml(sheet));
  });

  return zip;
}

/**
 * Generates a Uint8Array buffer for server-side XLSX downloads.
 */
export async function generateXlsxUint8Array(
  options: XlsxExportOptions,
): Promise<Uint8Array> {
  const zip = await buildXlsxZip(options);
  return await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Generates a browser-downloadable Blob for an XLSX workbook.
 */
export async function generateXlsxBlob(
  options: XlsxExportOptions,
): Promise<Blob> {
  const zip = await buildXlsxZip(options);
  return await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
