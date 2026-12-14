/**
 * Pure OpenXML (.pptx) presentation generator for Vane AI Slide Decks.
 * Uses JSZip without external locked dependencies.
 */

import JSZip from 'jszip';
import type { GroundedChartData, ParsedSlide, VisualBlockData } from './types';

export interface ExportPptxOptions {
  title: string;
  slides: ParsedSlide[];
  theme?: string;
  locale?: string;
  sources?: any[];
  includeSpeakerNotes?: boolean;
  includeSources?: boolean;
  labels?: {
    coverBadge?: string;
    slidesLabel?: string;
    slidePrefix?: string;
    diagramTitle?: string;
    bibliographyTitle?: string;
    bibliographyNotes?: string;
    sourcesPrefix?: string;
  };
}

interface ThemePalette {
  backgroundHex: string;
  cardBgHex: string;
  titleHex: string;
  textHex: string;
  accentHex: string;
  mutedHex: string;
  altAccentHex: string;
}

const MAX_SLIDES_EXPORT = 50;
const MAX_TABLE_ROWS = 30;
const MAX_TABLE_COLS = 12;
const MAX_SOURCES_EXPORT = 50;

const CHART_PALETTE_HEX = [
  '38BDF8',
  '34D399',
  'FBBF24',
  'A78BFA',
  'F87171',
  'FB923C',
  '2DD4BF',
  '818CF8',
];

const THEME_PALETTES: Record<string, ThemePalette> = {
  'dark-modern': {
    backgroundHex: '0B0F17',
    cardBgHex: '1E293B',
    titleHex: 'FFFFFF',
    textHex: 'CBD5E1',
    accentHex: '38BDF8',
    mutedHex: '64748B',
    altAccentHex: '34D399',
  },
  'minimal-light': {
    backgroundHex: 'F8FAFC',
    cardBgHex: 'FFFFFF',
    titleHex: '0F172A',
    textHex: '334155',
    accentHex: '2563EB',
    mutedHex: '64748B',
    altAccentHex: '0D9488',
  },
  'cyber-tech': {
    backgroundHex: '050811',
    cardBgHex: '0B1329',
    titleHex: '67E8F9',
    textHex: 'BAE6FD',
    accentHex: '06B6D4',
    mutedHex: '64748B',
    altAccentHex: 'A78BFA',
  },
  'business-emerald': {
    backgroundHex: '03221A',
    cardBgHex: '064E3B',
    titleHex: '6EE7B7',
    textHex: 'D1FAE5',
    accentHex: '34D399',
    mutedHex: '34D399',
    altAccentHex: '38BDF8',
  },
  'warm-gold': {
    backgroundHex: '14120E',
    cardBgHex: '292524',
    titleHex: 'FBBF24',
    textHex: 'E7E5E4',
    accentHex: 'F59E0B',
    mutedHex: 'A8A29E',
    altAccentHex: '38BDF8',
  },
};

function safeHex(color: string | undefined, fallback: string): string {
  if (!color || typeof color !== 'string') return fallback;
  const cleaned = color.replace(/^#/, '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(cleaned) ? cleaned.toUpperCase() : fallback;
}

const xmlEscape = (str: any): string => {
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

/**
 * Converts inline Markdown (**bold**, *italic*, [label](url)) into OOXML <a:r> runs.
 */
function buildInlineRunsXml(
  text: string,
  opts: { sz: number; colorHex: string; boldColorHex?: string },
): string {
  const cleaned = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\]\s*\[(?=\d)/g, ', ')
    .replace(/<[^>]*>/g, '');

  const segments = cleaned.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  const runs: string[] = [];

  for (const seg of segments) {
    if (!seg) continue;
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      const inner = seg.slice(2, -2);
      runs.push(`
              <a:r>
                <a:rPr lang="en-US" sz="${opts.sz}" b="1">
                  <a:solidFill><a:srgbClr val="${safeHex(opts.boldColorHex, opts.colorHex)}"/></a:solidFill>
                </a:rPr>
                <a:t>${xmlEscape(inner)}</a:t>
              </a:r>`);
    } else if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
      const inner = seg.slice(1, -1);
      runs.push(`
              <a:r>
                <a:rPr lang="en-US" sz="${opts.sz}" i="1">
                  <a:solidFill><a:srgbClr val="${opts.colorHex}"/></a:solidFill>
                </a:rPr>
                <a:t>${xmlEscape(inner)}</a:t>
              </a:r>`);
    } else if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      const inner = seg.slice(1, -1);
      runs.push(`
              <a:r>
                <a:rPr lang="en-US" sz="${opts.sz}" b="1">
                  <a:solidFill><a:srgbClr val="${opts.colorHex}"/></a:solidFill>
                </a:rPr>
                <a:t>${xmlEscape(inner)}</a:t>
              </a:r>`);
    } else {
      runs.push(`
              <a:r>
                <a:rPr lang="en-US" sz="${opts.sz}">
                  <a:solidFill><a:srgbClr val="${opts.colorHex}"/></a:solidFill>
                </a:rPr>
                <a:t>${xmlEscape(seg)}</a:t>
              </a:r>`);
    }
  }

  return runs.join('');
}

const cleanMarkdownLines = (md: string): string[] => {
  if (!md) return [];
  const lines = md.split('\n');
  const points: string[] = [];

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;
    if (
      line.startsWith('```') ||
      line.startsWith('<!--') ||
      line.startsWith('#')
    )
      continue;
    if (/^\|?\s*[-:]+[-|\s:]*\|?$/.test(line)) continue;

    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
      if (cells.length > 0) line = cells.join(' — ');
    }

    line = line.replace(/^[-*+]\s+/, '').replace(/^\d+\.\s+/, '');
    if (line.trim().length > 0) {
      points.push(line.trim());
    }
  }

  return points;
};

interface ParsedMdTable {
  columns: string[];
  rows: string[][];
}

const isTableSeparatorRow = (line: string): boolean =>
  /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line.trim());

const splitTableRowCells = (line: string): string[] => {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  return inner.split('|').map((c) => c.trim());
};

const parseMarkdownTables = (
  markdown: string,
): { tables: ParsedMdTable[]; remaining: string } => {
  const lines = (markdown || '').split('\n');
  const tables: ParsedMdTable[] = [];
  const outLines: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    const next = (lines[i + 1] || '').trim();
    if (line.startsWith('|') && isTableSeparatorRow(next)) {
      const columns = splitTableRowCells(line).slice(0, MAX_TABLE_COLS);
      const rows: string[][] = [];
      let j = i + 2;
      while (
        j < lines.length &&
        lines[j].trim().startsWith('|') &&
        rows.length < MAX_TABLE_ROWS
      ) {
        const cells = splitTableRowCells(lines[j]);
        rows.push(columns.map((_, idx) => cells[idx] ?? ''));
        j++;
      }
      tables.push({ columns, rows });
      i = j;
      continue;
    }
    outLines.push(lines[i]);
    i++;
  }
  return { tables, remaining: outLines.join('\n') };
};

const buildTableCellXml = (
  text: string,
  opts: {
    bold?: boolean;
    colorHex: string;
    fillHex: string;
    borderHex: string;
    sz: number;
  },
): string => `
              <a:tc>
                <a:txBody>
                  <a:bodyPr wrap="square" lIns="68580" rIns="68580" tIns="36576" bIns="36576" anchor="ctr">
                    <a:normAutofit fontScale="85000" lnSpcReduction="10000"/>
                  </a:bodyPr>
                  <a:lstStyle/>
                  <a:p>
                    <a:r>
                      <a:rPr lang="en-US" sz="${opts.sz}"${opts.bold ? ' b="1"' : ''}>
                        <a:solidFill><a:srgbClr val="${opts.colorHex}"/></a:solidFill>
                      </a:rPr>
                      <a:t>${xmlEscape(text.replace(/\*\*/g, ''))}</a:t>
                    </a:r>
                  </a:p>
                </a:txBody>
                <a:tcPr>
                  <a:lnL w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:lnL>
                  <a:lnR w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:lnR>
                  <a:lnT w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:lnT>
                  <a:lnB w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:lnB>
                  <a:solidFill><a:srgbClr val="${opts.fillHex}"/></a:solidFill>
                </a:tcPr>
              </a:tc>`;

const buildTableGraphicFrameXml = (
  table: ParsedMdTable,
  id: number,
  x: number,
  y: number,
  cx: number,
  cy: number,
  palette: ThemePalette,
): string => {
  const colCount = Math.max(table.columns.length, 1);
  const colWidth = Math.floor(cx / colCount);
  const headerH = 440000;
  const dataRowCount = Math.max(table.rows.length, 1);
  const dataH = Math.max(320000, Math.floor((cy - headerH) / dataRowCount));

  const gridCols = table.columns
    .map(() => `<a:gridCol w="${colWidth}"/>`)
    .join('');

  const headerCells = table.columns
    .map((c) =>
      buildTableCellXml(c, {
        bold: true,
        colorHex: 'FFFFFF',
        fillHex: palette.accentHex,
        borderHex: palette.mutedHex,
        sz: 1100,
      }),
    )
    .join('');
  const headerRow = `<a:tr h="${headerH}">${headerCells}</a:tr>`;

  const dataRows = table.rows
    .map((row, rIdx) => {
      const fillHex =
        rIdx % 2 === 0 ? palette.cardBgHex : palette.backgroundHex;
      const cells = row
        .map((cell) =>
          buildTableCellXml(cell, {
            colorHex: palette.textHex,
            fillHex,
            borderHex: palette.mutedHex,
            sz: 1000,
          }),
        )
        .join('');
      return `<a:tr h="${dataH}">${cells}</a:tr>`;
    })
    .join('');

  return `
      <p:graphicFrame>
        <p:nvGraphicFramePr>
          <p:cNvPr id="${id}" name="Table"/>
          <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
          <p:nvPr/>
        </p:nvGraphicFramePr>
        <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
            <a:tbl>
              <a:tblPr firstRow="1" bandRow="1"/>
              <a:tblGrid>${gridCols}</a:tblGrid>
              ${headerRow}
              ${dataRows}
            </a:tbl>
          </a:graphicData>
        </a:graphic>
      </p:graphicFrame>`;
};

function buildVectorChartXml(
  chart: GroundedChartData,
  nextId: () => number,
  box: { x: number; y: number; cx: number; cy: number },
  palette: ThemePalette,
): string {
  const series = Array.isArray(chart.series) ? chart.series : [];
  const primary = series[0]?.data || [];
  if (primary.length === 0) return '';

  const parts: string[] = [];
  const pad = 180000;
  const headerH = 420000;

  // Container card
  parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="ChartPanel"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.cx}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:ln>
        </p:spPr>
      </p:sp>`);

  // Title box
  const titleText = chart.title || 'Data Visualization';
  parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="ChartTitle"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${box.x + pad}" y="${box.y + 100000}"/><a:ext cx="${box.cx - pad * 2}" cy="${headerH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="85000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1300" b="1">
                <a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill>
              </a:rPr>
              <a:t>${xmlEscape(titleText)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);

  const plotX = box.x + pad;
  const plotY = box.y + headerH + 140000;
  const plotW = Math.max(box.cx - pad * 2, 1000000);
  const plotH = Math.max(box.cy - headerH - 360000, 800000);

  if (chart.type === 'pie' || chart.type === 'doughnut') {
    const sum = primary.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
    const rowCount = Math.min(primary.length, 6);
    const rowH = Math.floor(plotH / rowCount);
    const barMaxW = Math.floor(plotW * 0.55);

    primary.slice(0, rowCount).forEach((pt, idx) => {
      const pct = Math.round((Math.max(0, pt.value) / sum) * 100);
      const fillHex = safeHex(
        pt.color,
        CHART_PALETTE_HEX[idx % CHART_PALETTE_HEX.length],
      );
      const curY = plotY + idx * rowH;
      const barW = Math.max(Math.floor((pct / 100) * barMaxW), 140000);

      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="PieLabel${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${plotX}" y="${curY}"/><a:ext cx="${Math.floor(plotW * 0.42)}" cy="${Math.max(rowH - 60000, 200000)}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr" wrap="square"><a:normAutofit fontScale="80000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(pt.label)} (${pct}%)</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="PieBar${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${plotX + Math.floor(plotW * 0.44)}" y="${curY + 60000}"/><a:ext cx="${barW}" cy="${Math.max(rowH - 160000, 140000)}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 15000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`);
    });
  } else {
    // Vertical grouped bar chart representation (works cleanly for bar & line datasets)
    const allVals = series.flatMap((s) => s.data.map((d) => Math.abs(d.value)));
    const maxVal = Math.max(...allVals, 1);
    const catCount = Math.min(primary.length, 8);
    const catSlotW = Math.floor(plotW / catCount);
    const labelZoneH = 340000;
    const valZoneH = 240000;
    const maxBarH = Math.max(plotH - labelZoneH - valZoneH, 400000);
    const seriesCount = Math.min(series.length, 3);

    for (let idx = 0; idx < catCount; idx++) {
      const catLabel = primary[idx]?.label || `Item ${idx + 1}`;
      const slotX = plotX + idx * catSlotW;
      const barGroupW = Math.floor(catSlotW * 0.72);
      const singleBarW = Math.max(
        Math.floor(barGroupW / seriesCount) - 30000,
        100000,
      );
      const groupStartX = slotX + Math.floor((catSlotW - barGroupW) / 2);

      for (let sIdx = 0; sIdx < seriesCount; sIdx++) {
        const pt = series[sIdx]?.data[idx];
        if (!pt) continue;
        const barH = Math.max(
          Math.floor((Math.abs(pt.value) / maxVal) * maxBarH),
          120000,
        );
        const barX = groupStartX + sIdx * (singleBarW + 30000);
        const barY = plotY + valZoneH + (maxBarH - barH);
        const fillHex = safeHex(
          pt.color || series[sIdx]?.color,
          seriesCount > 1
            ? CHART_PALETTE_HEX[sIdx % CHART_PALETTE_HEX.length]
            : CHART_PALETTE_HEX[idx % CHART_PALETTE_HEX.length],
        );
        const valText = `${pt.value}${pt.unit || chart.unit ? ` ${pt.unit || chart.unit}` : ''}`;

        parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="BarVal${idx}_${sIdx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${barX - 40000}" y="${barY - valZoneH}"/><a:ext cx="${singleBarW + 80000}" cy="${valZoneH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="b" wrap="none"><a:normAutofit fontScale="75000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/>
            <a:r>
              <a:rPr lang="en-US" sz="950" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(valText)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="BarRect${idx}_${sIdx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${barX}" y="${barY}"/><a:ext cx="${singleBarW}" cy="${barH}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`);
      }

      // Category X-axis label
      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="BarLbl${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${slotX + 20000}" y="${plotY + valZoneH + maxBarH + 40000}"/><a:ext cx="${Math.max(catSlotW - 40000, 200000)}" cy="${labelZoneH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="t" wrap="square"><a:normAutofit fontScale="75000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/>
            <a:r>
              <a:rPr lang="en-US" sz="950"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(catLabel)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);
    }
  }

  return parts.join('\n');
}

function buildVisualBlockXml(
  visual: VisualBlockData,
  nextId: () => number,
  box: { x: number; y: number; cx: number; cy: number },
  palette: ThemePalette,
): string {
  const parts: string[] = [];
  const gap = 140000;

  // Metrics / KPI cards
  if (visual.metrics && visual.metrics.length > 0) {
    const items = visual.metrics.slice(0, 4);
    const cardW = Math.floor(
      (box.cx - gap * (items.length - 1)) / items.length,
    );
    items.forEach((m, idx) => {
      const cardX = box.x + idx * (cardW + gap);
      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="KpiCard${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${cardX}" y="${box.y}"/><a:ext cx="${cardW}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 5000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="140000" rIns="140000" tIns="160000" bIns="120000" anchor="ctr">
            <a:normAutofit fontScale="80000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(m.label.toUpperCase())}</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:pPr spaceBefore="60000"/>
            <a:r>
              <a:rPr lang="en-US" sz="2400" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(m.value)}</a:t>
            </a:r>
          </a:p>
          ${
            m.delta || m.detail
              ? `<a:p>
            <a:pPr spaceBefore="60000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1050"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape([m.delta, m.detail].filter(Boolean).join(' • '))}</a:t>
            </a:r>
          </a:p>`
              : ''
          }
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="KpiAccent${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${cardX + 120000}" y="${box.y}"/><a:ext cx="${Math.max(cardW - 240000, 100000)}" cy="55000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`);
    });
    return parts.join('\n');
  }

  // Process steps with connecting arrows
  if (visual.steps && visual.steps.length > 0) {
    const items = visual.steps.slice(0, 5);
    const arrowGap = 180000;
    const arrowW = 110000;
    const arrowH = 160000;
    const cardW = Math.floor(
      (box.cx - arrowGap * Math.max(items.length - 1, 0)) / items.length,
    );
    items.forEach((step, idx) => {
      const cardX = box.x + idx * (cardW + arrowGap);
      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="StepCard${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${cardX}" y="${box.y}"/><a:ext cx="${cardW}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 5000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="120000" rIns="120000" tIns="130000" bIns="120000">
            <a:normAutofit fontScale="80000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1150" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${idx + 1}. ${xmlEscape(step.label)}</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:pPr spaceBefore="80000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1050"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(step.desc)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);

      if (idx < items.length - 1) {
        const arrowX = cardX + cardW + Math.floor((arrowGap - arrowW) / 2);
        const arrowY = box.y + Math.floor((box.cy - arrowH) / 2);
        parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="StepArrow${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${arrowX}" y="${arrowY}"/><a:ext cx="${arrowW}" cy="${arrowH}"/></a:xfrm>
          <a:prstGeom prst="rightArrow"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`);
      }
    });
    return parts.join('\n');
  }

  // Two-column comparison
  if (visual.columns && visual.columns.length >= 2) {
    const cols = visual.columns.slice(0, 2);
    const colW = Math.floor((box.cx - gap) / 2);
    cols.forEach((col, idx) => {
      const colX = box.x + idx * (colW + gap);
      const borderHex = idx === 0 ? palette.accentHex : palette.altAccentHex;
      const itemsXml = col.items
        .slice(0, 6)
        .map(
          (item) => `
          <a:p>
            <a:pPr marL="200000" indent="-200000" spaceBefore="70000">
              <a:buClr><a:srgbClr val="${borderHex}"/></a:buClr>
              <a:buChar char="•"/>
            </a:pPr>
            ${buildInlineRunsXml(item, { sz: 1150, colorHex: palette.textHex, boldColorHex: palette.titleHex })}
          </a:p>`,
        )
        .join('');

      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="CompCol${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${colX}" y="${box.y}"/><a:ext cx="${colW}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="${borderHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="160000" rIns="160000" tIns="140000" bIns="140000">
            <a:normAutofit fontScale="80000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1400" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(col.title)}${col.badge ? ` (${xmlEscape(col.badge)})` : ''}</a:t>
            </a:r>
          </a:p>
          ${itemsXml}
        </p:txBody>
      </p:sp>`);
    });
    return parts.join('\n');
  }

  // Concept cards
  if (visual.cards && visual.cards.length > 0) {
    const items = visual.cards.slice(0, 4);
    const cardW = Math.floor(
      (box.cx - gap * (items.length - 1)) / items.length,
    );
    items.forEach((card, idx) => {
      const cardX = box.x + idx * (cardW + gap);
      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="ConceptCard${idx}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${cardX}" y="${box.y}"/><a:ext cx="${cardW}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="130000" rIns="130000" tIns="130000" bIns="130000">
            <a:normAutofit fontScale="80000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1250" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(card.title)}</a:t>
            </a:r>
          </a:p>
          ${
            card.description
              ? `<a:p>
            <a:pPr spaceBefore="80000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1050"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(card.description)}</a:t>
            </a:r>
          </a:p>`
              : ''
          }
          ${
            card.impact
              ? `<a:p>
            <a:pPr spaceBefore="90000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1000" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(card.impact)}</a:t>
            </a:r>
          </a:p>`
              : ''
          }
        </p:txBody>
      </p:sp>`);
    });
    return parts.join('\n');
  }

  // Fallback generic vector infographic card
  parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="InfographicCard"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.cx}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="160000" rIns="160000" tIns="140000" bIns="140000" anchor="ctr">
            <a:normAutofit fontScale="85000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1300" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(visual.title)}</a:t>
            </a:r>
          </a:p>
          ${
            visual.description
              ? `<a:p>
            <a:pPr spaceBefore="70000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1100"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(visual.description)}</a:t>
            </a:r>
          </a:p>`
              : ''
          }
        </p:txBody>
      </p:sp>`);
  return parts.join('\n');
}

function parseMermaidNodesAndEdges(diagram: string): {
  nodes: Array<{ id: string; label: string }>;
  feedbackNotes: string[];
} {
  const nodeLabels = new Map<string, string>();
  const orderedIds: string[] = [];
  const edges: Array<{ from: string; to: string }> = [];

  const registerNode = (id: string, rawLabel?: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    if (!orderedIds.includes(cleanId)) {
      orderedIds.push(cleanId);
    }
    if (rawLabel) {
      const cleanedLabel = rawLabel
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedLabel) {
        nodeLabels.set(cleanId, cleanedLabel);
      }
    }
  };

  const nodePattern =
    /\b([A-Za-z0-9_-]+)\s*(?:\(\[([^\]]+)\]\)|\[\(([^)]+)\)\]|\[\[([^\]]+)\]\]|\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})/g;

  const lines = (diagram || '').split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (
      !line ||
      /^(?:flowchart|graph|sequenceDiagram|stateDiagram|classDiagram|erDiagram|subgraph|end|classDef|style|%%)/i.test(
        line,
      )
    ) {
      continue;
    }

    nodePattern.lastIndex = 0;
    let nm: RegExpExecArray | null;
    while ((nm = nodePattern.exec(line)) !== null) {
      const label = nm[2] || nm[3] || nm[4] || nm[5] || nm[6] || nm[7];
      registerNode(nm[1], label);
    }

    // Parse chains like A[...] --> B[...] --> C[...]
    const segments = line.split(/\s*(?:-->|==>|-.->|---)\s*(?:\|[^|]*\|\s*)?/);
    if (segments.length >= 2) {
      for (let i = 0; i < segments.length - 1; i++) {
        const fromId = segments[i].trim().match(/^([A-Za-z0-9_-]+)/)?.[1];
        const toId = segments[i + 1].trim().match(/^([A-Za-z0-9_-]+)/)?.[1];
        if (fromId && toId) {
          registerNode(fromId);
          registerNode(toId);
          edges.push({ from: fromId, to: toId });
        }
      }
    }
  }

  const indexById = new Map<string, number>();
  orderedIds.forEach((id, idx) => indexById.set(id, idx));

  const feedbackNotes: string[] = [];
  for (const edge of edges) {
    const fIdx = indexById.get(edge.from) ?? -1;
    const tIdx = indexById.get(edge.to) ?? -1;
    if (fIdx > tIdx && tIdx >= 0) {
      const fromLabel = nodeLabels.get(edge.from) || edge.from;
      const toLabel = nodeLabels.get(edge.to) || edge.to;
      feedbackNotes.push(`${fromLabel} → ${toLabel}`);
    }
  }

  const nodes = orderedIds
    .slice(0, 6)
    .map((id) => ({ id, label: nodeLabels.get(id) || id }));

  return { nodes, feedbackNotes: feedbackNotes.slice(0, 2) };
}

function buildMermaidBoxXml(
  diagram: string,
  nextId: () => number,
  box: { x: number; y: number; cx: number; cy: number },
  palette: ThemePalette,
  diagramTitle = 'ARCHITECTURE & FLOW',
): string {
  const { nodes, feedbackNotes } = parseMermaidNodesAndEdges(diagram);
  const pad = 160000;
  const headerH = 340000;

  const parts: string[] = [];
  parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="DiagramPanel"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.cx}" cy="${box.cy}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:ln>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="DiagramHeader"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${box.x + pad}" y="${box.y + 80000}"/><a:ext cx="${box.cx - pad * 2}" cy="${headerH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1100" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(diagramTitle)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);

  if (nodes.length >= 2) {
    const innerX = box.x + pad;
    const innerW = box.cx - pad * 2;
    const feedbackH = feedbackNotes.length > 0 ? 280000 : 0;
    const innerY = box.y + headerH + 140000;
    const innerH = Math.max(box.cy - headerH - 260000 - feedbackH, 700000);

    const row1Count =
      nodes.length <= 4 ? nodes.length : Math.ceil(nodes.length / 2);
    const rows =
      nodes.length <= 4
        ? [nodes]
        : [nodes.slice(0, row1Count), nodes.slice(row1Count)];

    const rowGap = rows.length > 1 ? 160000 : 0;
    const rowH = Math.floor(
      (innerH - rowGap * (rows.length - 1)) / rows.length,
    );
    const arrowGap = 150000;
    const arrowW = 100000;
    const arrowH = 140000;

    let globalIdx = 0;
    rows.forEach((rowNodes, rIdx) => {
      const curY = innerY + rIdx * (rowH + rowGap);
      const nodeW = Math.floor(
        (innerW - arrowGap * Math.max(rowNodes.length - 1, 0)) /
          rowNodes.length,
      );

      rowNodes.forEach((node, nIdx) => {
        const nodeX = innerX + nIdx * (nodeW + arrowGap);
        const stepNum = ++globalIdx;
        parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="DiagramNode${stepNum}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${nodeX}" y="${curY}"/><a:ext cx="${nodeW}" cy="${rowH}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill>
          <a:ln w="15875"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="90000" rIns="90000" tIns="80000" bIns="80000" anchor="ctr">
            <a:normAutofit fontScale="75000"/>
          </a:bodyPr>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/>
            <a:r>
              <a:rPr lang="en-US" sz="950" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${stepNum}</a:t>
            </a:r>
          </a:p>
          <a:p><a:pPr algn="ctr" spaceBefore="30000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(node.label)}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);

        if (nIdx < rowNodes.length - 1) {
          const arrowX = nodeX + nodeW + Math.floor((arrowGap - arrowW) / 2);
          const arrowY = curY + Math.floor((rowH - arrowH) / 2);
          parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="DiagramArrow${stepNum}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${arrowX}" y="${arrowY}"/><a:ext cx="${arrowW}" cy="${arrowH}"/></a:xfrm>
          <a:prstGeom prst="rightArrow"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`);
        }
      });
    });

    if (feedbackNotes.length > 0) {
      parts.push(`
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="DiagramFeedback"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${innerX}" y="${innerY + innerH + 40000}"/><a:ext cx="${innerW}" cy="220000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"><a:normAutofit fontScale="80000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/>
            <a:r>
              <a:rPr lang="en-US" sz="950" i="1"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(feedbackNotes.join('   •   '))}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`);
    }
  }

  return parts.join('\n');
}

async function buildPptxZip(options: ExportPptxOptions): Promise<JSZip> {
  const {
    title,
    slides: rawSlides,
    theme = 'dark-modern',
    locale = 'en-US',
    sources: rawSources = [],
    includeSpeakerNotes = true,
    includeSources = true,
    labels = {},
  } = options;

  const palette = THEME_PALETTES[theme] || THEME_PALETTES['dark-modern'];
  const slides = (rawSlides || []).slice(0, MAX_SLIDES_EXPORT);
  const sources = (rawSources || []).slice(0, MAX_SOURCES_EXPORT);

  const JSZipConstructor = (JSZip as any).default || JSZip;
  const zip = new JSZipConstructor();

  const validateAndAddXml = (path: string, xmlContent: string) => {
    if (typeof DOMParser !== 'undefined') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlContent, 'application/xml');
        const parserErrors = doc.getElementsByTagName('parsererror');
        if (
          parserErrors.length > 0 ||
          doc.documentElement?.nodeName === 'parsererror'
        ) {
          console.warn(`[PPTX Validator Warning] ${path}`);
        }
      } catch {}
    }
    zip.file(path, xmlContent);
  };

  // Avoid duplicate synthetic cover slide when Slide 1 is already a hero title slide
  const firstIsHero =
    slides.length > 0 &&
    (slides[0].layout === 'hero' ||
      (slides[0].charts.length === 0 &&
        slides[0].visuals.length === 0 &&
        (slides[0].mermaidDiagrams?.length || 0) === 0 &&
        !/\|[^\n]+\|/.test(slides[0].bodyMarkdown)));

  const heroSlide = firstIsHero ? slides[0] : null;
  const contentSlides = firstIsHero ? slides.slice(1) : slides;
  const hasBiblio = includeSources && sources.length > 0;
  const totalSlidesCount = 1 + contentSlides.length + (hasBiblio ? 1 : 0);

  // 1. [Content_Types].xml
  let contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
`;
  for (let i = 1; i <= totalSlidesCount; i++) {
    contentTypesXml += `  <Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>\n`;
    if (includeSpeakerNotes) {
      contentTypesXml += `  <Override PartName="/ppt/notesSlides/notesSlide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>\n`;
    }
  }
  contentTypesXml += `</Types>`;
  validateAndAddXml('[Content_Types].xml', contentTypesXml);

  // 2. _rels/.rels
  validateAndAddXml(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );

  // 3. ppt/theme/theme1.xml
  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Vane Theme">
  <a:themeElements>
    <a:clrScheme name="Vane">
      <a:dk1><a:srgbClr val="${palette.backgroundHex}"/></a:dk1>
      <a:lt1><a:srgbClr val="${palette.titleHex}"/></a:lt1>
      <a:dk2><a:srgbClr val="${palette.cardBgHex}"/></a:dk2>
      <a:lt2><a:srgbClr val="${palette.textHex}"/></a:lt2>
      <a:accent1><a:srgbClr val="${palette.accentHex}"/></a:accent1>
      <a:accent2><a:srgbClr val="38BDF8"/></a:accent2>
      <a:accent3><a:srgbClr val="34D399"/></a:accent3>
      <a:accent4><a:srgbClr val="FBBF24"/></a:accent4>
      <a:accent5><a:srgbClr val="F87171"/></a:accent5>
      <a:accent6><a:srgbClr val="A78BFA"/></a:accent6>
      <a:hlink><a:srgbClr val="${palette.accentHex}"/></a:hlink>
      <a:folHlink><a:srgbClr val="${palette.accentHex}"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Vane">
      <a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Vane">
      <a:fillStyleLst><a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;
  validateAndAddXml('ppt/theme/theme1.xml', themeXml);

  // 4. ppt/slideMasters/slideMaster1.xml & rels
  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst>
    <p:sldLayoutId id="2147483649" r:id="rIdLayout1"/>
  </p:sldLayoutIdLst>
  <p:txStyles>
    <p:titleStyle>
      <a:lvl1pPr algn="l"><a:defRPr sz="4400" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr>
    </p:titleStyle>
    <p:bodyStyle>
      <a:lvl1pPr algn="l"><a:defRPr sz="2000" kern="1200"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>
    </p:bodyStyle>
    <p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:otherStyle>
  </p:txStyles>
</p:sldMaster>`;
  validateAndAddXml('ppt/slideMasters/slideMaster1.xml', slideMasterXml);

  validateAndAddXml(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdTheme1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  // 5. ppt/slideLayouts/slideLayout1.xml & rels
  validateAndAddXml(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  );

  validateAndAddXml(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  // 6. ppt/_rels/presentation.xml.rels & ppt/presentation.xml
  let presRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
`;
  let presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster1"/></p:sldMasterIdLst>
  <p:sldIdLst>
`;
  for (let i = 1; i <= totalSlidesCount; i++) {
    presRelsXml += `  <Relationship Id="rIdSlide${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>\n`;
    presentationXml += `    <p:sldId id="${255 + i}" r:id="rIdSlide${i}"/>\n`;
  }
  presRelsXml += `</Relationships>`;
  presentationXml += `  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;
  validateAndAddXml('ppt/_rels/presentation.xml.rels', presRelsXml);
  validateAndAddXml('ppt/presentation.xml', presentationXml);

  const createNotesSlide = (slideIndex: number, notesText: string) => {
    const noteParagraphs = (notesText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map(
        (line) => `
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1200"/>
              <a:t>${xmlEscape(line)}</a:t>
            </a:r>
          </a:p>`,
      )
      .join('');

    const notesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="457200" y="3429000"/><a:ext cx="5943600" cy="5257800"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:lstStyle/>
          ${noteParagraphs || '<a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t></a:t></a:r></a:p>'}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`;

    validateAndAddXml(`ppt/notesSlides/notesSlide${slideIndex}.xml`, notesXml);
    validateAndAddXml(
      `ppt/notesSlides/_rels/notesSlide${slideIndex}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideIndex}.xml"/>
</Relationships>`,
    );
  };

  const createSlideRels = (slideIndex: number, hasNotes: boolean) => {
    let rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
`;
    if (hasNotes) {
      rels += `  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slideIndex}.xml"/>\n`;
    }
    rels += `</Relationships>`;
    validateAndAddXml(`ppt/slides/_rels/slide${slideIndex}.xml.rels`, rels);
  };

  // SLIDE 1: HERO / COVER SLIDE
  const heroBullets = heroSlide
    ? cleanMarkdownLines(heroSlide.bodyMarkdown).slice(0, 4)
    : [];
  const heroTitle = heroSlide?.title || title || 'AI Presentation';
  const heroSubtitle =
    heroSlide?.subtitle ||
    `${labels.slidesLabel || 'Slides'}: ${slides.length}  |  Vane AI  |  ${new Date().toLocaleDateString(locale || 'en-US')}`;

  const heroBulletsXml = heroBullets
    .map(
      (pt) => `
          <a:p>
            <a:pPr marL="240000" indent="-240000" spaceBefore="100000">
              <a:buClr><a:srgbClr val="${palette.accentHex}"/></a:buClr>
              <a:buChar char="•"/>
            </a:pPr>
            ${buildInlineRunsXml(pt, { sz: 1400, colorHex: palette.textHex, boldColorHex: palette.titleHex })}
          </a:p>`,
    )
    .join('');

  const coverSlideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Background"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="AccentLine"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="800000" y="1500000"/><a:ext cx="110000" cy="3600000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="HeroText"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="1150000" y="1400000"/><a:ext cx="10100000" cy="4200000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="85000" lnSpcReduction="10000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(labels.coverBadge || 'PRESENTATION • VANE AI')}</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:pPr spaceBefore="160000"/>
            <a:r>
              <a:rPr lang="en-US" sz="3600" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(heroTitle)}</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:pPr spaceBefore="180000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1500"><a:solidFill><a:srgbClr val="${palette.textHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(heroSubtitle)}</a:t>
            </a:r>
          </a:p>
          ${heroBulletsXml}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  validateAndAddXml('ppt/slides/slide1.xml', coverSlideXml);
  createSlideRels(1, includeSpeakerNotes);
  if (includeSpeakerNotes) {
    createNotesSlide(
      1,
      heroSlide?.speakerNotes || `Introduction to the presentation: ${title}`,
    );
  }

  // CONTENT SLIDES
  contentSlides.forEach((slideItem, cIdx) => {
    const slideNumber = cIdx + 2;
    const displayIdx = firstIsHero ? cIdx + 2 : cIdx + 1;
    let shapeIdCounter = 2;
    const nextId = () => shapeIdCounter++;

    const { tables, remaining: bulletsMarkdown } = parseMarkdownTables(
      slideItem.bodyMarkdown,
    );
    const bulletPoints = cleanMarkdownLines(bulletsMarkdown);
    const hasTables = tables.length > 0;
    const hasCharts = !!(slideItem.charts && slideItem.charts.length > 0);
    const hasVisuals = !!(slideItem.visuals && slideItem.visuals.length > 0);
    const hasMermaid = !!(
      slideItem.mermaidDiagrams && slideItem.mermaidDiagrams.length > 0
    );
    const hasVisualOrTable = hasTables || hasCharts || hasVisuals || hasMermaid;

    const buildBulletsParagraphs = (sz: number) => {
      if (bulletPoints.length > 0) {
        return bulletPoints
          .map(
            (point) => `
          <a:p>
            <a:pPr marL="240000" indent="-240000" spaceBefore="110000">
              <a:buClr><a:srgbClr val="${palette.accentHex}"/></a:buClr>
              <a:buSzPct val="85000"/>
              <a:buChar char="•"/>
            </a:pPr>
            ${buildInlineRunsXml(point, {
              sz,
              colorHex: palette.textHex,
              boldColorHex: palette.titleHex,
            })}
          </a:p>`,
          )
          .join('');
      }
      if (!hasVisualOrTable && slideItem.bodyMarkdown.trim()) {
        return `<a:p>${buildInlineRunsXml(slideItem.bodyMarkdown, {
          sz,
          colorHex: palette.textHex,
          boldColorHex: palette.titleHex,
        })}</a:p>`;
      }
      return '';
    };

    const isSplitLayout =
      slideItem.layout === 'split' &&
      bulletPoints.length > 0 &&
      hasVisualOrTable;

    let bodyBoxXml = '';
    let visualShapesXml = '';

    const contentTopY = 1850000;
    const contentBottomY = 6200000;
    const fullContentH = contentBottomY - contentTopY; // 4,350,000

    if (isSplitLayout) {
      const leftBox = {
        x: 685800,
        y: contentTopY,
        cx: 4950000,
        cy: fullContentH,
      };
      const rightBox = {
        x: 5850000,
        y: contentTopY,
        cx: 5650000,
        cy: fullContentH,
      };

      bodyBoxXml = `
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="SplitBody"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="${leftBox.x}" y="${leftBox.y}"/><a:ext cx="${leftBox.cx}" cy="${leftBox.cy}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="82000" lnSpcReduction="15000"/></a:bodyPr>
          <a:lstStyle/>
          ${buildBulletsParagraphs(1450)}
        </p:txBody>
      </p:sp>`;

      if (hasCharts) {
        visualShapesXml += buildVectorChartXml(
          slideItem.charts[0],
          nextId,
          rightBox,
          palette,
        );
      } else if (hasVisuals) {
        visualShapesXml += buildVisualBlockXml(
          slideItem.visuals[0],
          nextId,
          rightBox,
          palette,
        );
      } else if (hasMermaid) {
        visualShapesXml += buildMermaidBoxXml(
          slideItem.mermaidDiagrams[0],
          nextId,
          rightBox,
          palette,
          labels.diagramTitle || 'ARCHITECTURE & FLOW',
        );
      } else if (hasTables) {
        visualShapesXml += buildTableGraphicFrameXml(
          tables[0],
          nextId(),
          rightBox.x,
          rightBox.y,
          rightBox.cx,
          rightBox.cy,
          palette,
        );
      }
    } else {
      // Stacked / full-width layout with height tuned to visual type
      const isCompactVisual = Boolean(
        hasVisuals &&
        (slideItem.visuals[0]?.metrics?.length ||
          slideItem.visuals[0]?.steps?.length ||
          slideItem.visuals[0]?.cards?.length),
      );
      const visualH = hasVisualOrTable
        ? bulletPoints.length > 0
          ? isCompactVisual
            ? 2100000
            : 2650000
          : fullContentH
        : 0;
      const proseY = hasVisualOrTable
        ? contentTopY + visualH + 170000
        : contentTopY;
      const proseH = hasVisualOrTable
        ? bulletPoints.length > 0
          ? Math.max(contentBottomY - proseY, 900000)
          : 0
        : fullContentH;

      const visualY = contentTopY;

      if (hasVisualOrTable) {
        const visualBox = {
          x: 914400,
          y: visualY,
          cx: 10363200,
          cy: visualH,
        };
        if (hasCharts) {
          visualShapesXml += buildVectorChartXml(
            slideItem.charts[0],
            nextId,
            visualBox,
            palette,
          );
        } else if (hasVisuals) {
          visualShapesXml += buildVisualBlockXml(
            slideItem.visuals[0],
            nextId,
            visualBox,
            palette,
          );
        } else if (hasMermaid) {
          visualShapesXml += buildMermaidBoxXml(
            slideItem.mermaidDiagrams[0],
            nextId,
            visualBox,
            palette,
            labels.diagramTitle || 'ARCHITECTURE & FLOW',
          );
        } else if (hasTables) {
          visualShapesXml += buildTableGraphicFrameXml(
            tables[0],
            nextId(),
            visualBox.x,
            visualBox.y,
            visualBox.cx,
            visualBox.cy,
            palette,
          );
        }
      }

      if (proseH > 0) {
        const paragraphs = buildBulletsParagraphs(1500);
        if (paragraphs) {
          const isClosingCard =
            slideItem.layout === 'closing' && !hasVisualOrTable;
          if (isClosingCard) {
            bodyBoxXml = `
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="ClosingCard"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="${proseY}"/><a:ext cx="10363200" cy="${proseH}"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.cardBgHex}"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="280000" rIns="220000" tIns="220000" bIns="220000" anchor="ctr">
            <a:normAutofit fontScale="82000" lnSpcReduction="15000"/>
          </a:bodyPr>
          <a:lstStyle/>
          ${paragraphs}
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="ClosingAccent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="${proseY}"/><a:ext cx="95000" cy="${proseH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>`;
          } else {
            bodyBoxXml = `
      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="BodyContent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="${proseY}"/><a:ext cx="10363200" cy="${proseH}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="82000" lnSpcReduction="15000"/></a:bodyPr>
          <a:lstStyle/>
          ${paragraphs}
        </p:txBody>
      </p:sp>`;
          }
        }
      }
    }

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>

      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="Background"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>

      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="Header"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="420000"/><a:ext cx="10820400" cy="1300000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="88000"/></a:bodyPr>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(labels.slidePrefix || 'SLIDE')} ${displayIdx} / ${slides.length}</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:pPr spaceBefore="40000"/>
            <a:r>
              <a:rPr lang="en-US" sz="2200" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(slideItem.title || `Slide ${displayIdx}`)}</a:t>
            </a:r>
          </a:p>
          ${
            slideItem.subtitle
              ? `<a:p>
            <a:pPr spaceBefore="35000"/>
            <a:r>
              <a:rPr lang="en-US" sz="1250" i="1"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(slideItem.subtitle)}</a:t>
            </a:r>
          </a:p>`
              : ''
          }
        </p:txBody>
      </p:sp>

      ${bodyBoxXml}
      ${visualShapesXml}

      <p:sp>
        <p:nvSpPr><p:cNvPr id="${nextId()}" name="Footer"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="6320000"/><a:ext cx="10820400" cy="340000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1000"><a:solidFill><a:srgbClr val="${palette.mutedHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(title || 'Presentation')}${slideItem.citations?.length ? `   |   ${labels.sourcesPrefix || 'Sources:'} [${slideItem.citations.join(', ')}]` : ''}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

    validateAndAddXml(`ppt/slides/slide${slideNumber}.xml`, slideXml);
    createSlideRels(slideNumber, includeSpeakerNotes);
    if (includeSpeakerNotes) {
      createNotesSlide(
        slideNumber,
        slideItem.speakerNotes || `Notes for slide ${displayIdx}`,
      );
    }
  });

  // OPTIONAL BIBLIOGRAPHY SLIDE
  if (hasBiblio) {
    const biblioSlideNumber = totalSlidesCount;
    const sourcePointsXml = sources
      .map((s, idx) => {
        const srcTitle =
          s?.metadata?.title || s?.metadata?.fileName || `Source [${idx + 1}]`;
        const url = s?.metadata?.url || '';
        return `
          <a:p>
            <a:pPr marL="285750" indent="-285750" spaceBefore="80000">
              <a:buClr><a:srgbClr val="${palette.accentHex}"/></a:buClr>
              <a:buSzPct val="80000"/>
              <a:buChar char="•"/>
            </a:pPr>
            <a:r>
              <a:rPr lang="en-US" sz="1150" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>[${idx + 1}] ${xmlEscape(srcTitle)}${url ? ': ' : ''}</a:t>
            </a:r>
            ${
              url
                ? `<a:r>
              <a:rPr lang="en-US" sz="1050"><a:solidFill><a:srgbClr val="${palette.accentHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(url)}</a:t>
            </a:r>`
                : ''
            }
          </a:p>`;
      })
      .join('\n');

    const biblioSlideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Background"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${palette.backgroundHex}"/></a:solidFill>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="600000"/><a:ext cx="10363200" cy="1000000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="2400" b="1"><a:solidFill><a:srgbClr val="${palette.titleHex}"/></a:solidFill></a:rPr>
              <a:t>${xmlEscape(labels.bibliographyTitle || 'BIBLIOGRAPHY AND RESEARCH SOURCES')}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="SourcesContent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="1700000"/><a:ext cx="10363200" cy="4700000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"><a:normAutofit fontScale="${sources.length > 14 ? '70000' : sources.length > 9 ? '82000' : '95000'}" lnSpcReduction="${sources.length > 14 ? '20000' : '0'}"/></a:bodyPr>
          <a:lstStyle/>
          ${sourcePointsXml}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

    validateAndAddXml(
      `ppt/slides/slide${biblioSlideNumber}.xml`,
      biblioSlideXml,
    );
    createSlideRels(biblioSlideNumber, includeSpeakerNotes);
    if (includeSpeakerNotes) {
      createNotesSlide(
        biblioSlideNumber,
        labels.bibliographyNotes ||
          'Overview of sources collected during web research.',
      );
    }
  }

  return zip;
}

export const generatePptxUint8Array = async (
  options: ExportPptxOptions,
): Promise<Uint8Array> => {
  const zip = await buildPptxZip(options);
  return await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
};

export const exportPresentationToPptx = async (
  options: ExportPptxOptions,
): Promise<void> => {
  const zip = await buildPptxZip(options);
  const pptxBlob = await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });

  const filename = `${(options.title || 'presentation')
    .toLowerCase()
    .replace(/[^a-z0-9а-яążśźęćńółüöä-]/gi, '_')}.pptx`;
  const url = URL.createObjectURL(pptxBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
