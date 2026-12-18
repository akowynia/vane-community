import z from 'zod';
import { repairJson } from '@toolsycc/json-repair';
import type {
  GroundedChartData,
  GroundedChartSeries,
  GroundedDataPoint,
  MetricItem,
  ParsedSlide,
  SlideLayout,
  VisualBlockData,
} from './types';

const ALLOWED_LAYOUTS = new Set<SlideLayout>([
  'hero',
  'split',
  'two-column',
  'kpi',
  'timeline',
  'table',
  'diagram',
  'closing',
  'content',
]);

const MAX_SLIDES = 40;
const MAX_SERIES = 4;
const MAX_DATA_POINTS = 12;
const MAX_VISUAL_ITEMS = 8;
const MAX_MERMAID_DIAGRAMS = 2;
const MAX_MERMAID_CHARS = 8000;

const PRESENTATION_FENCE_LANGS = new Set([
  'chart',
  'chart-bar',
  'chart-line',
  'chart-pie',
  'chart-doughnut',
  'metrics',
  'kpi',
  'metric_card',
  'kpi_grid',
  'process',
  'timeline',
  'process_flow',
  'comparison',
  'cards',
  'card',
  'illustration',
  'visual',
  'infographic',
  'table',
]);

/**
 * Validates external URLs strictly to http/https to prevent javascript:/data:/vbscript: injection.
 */
export function sanitizeExternalUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Safely extracts a clean hostname from an optional URL without throwing.
 */
export function safeHostname(url?: string | null): string {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Parses JSON robustly, falling back to json-repair when the LLM drops commas or quotes.
 */
export function safeJsonParseWithRepair(raw: string): any | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 50000) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    // Fallback to json-repair
  }

  try {
    const repaired = repairJson(trimmed, { extractJson: true });
    if (typeof repaired === 'string') {
      return JSON.parse(repaired);
    }
    if (repaired && typeof repaired === 'object') {
      return repaired;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Removes reasoning-model thinking blocks (<think>, <thought>, <thinking>, <reasoning>),
 * including orphan closing tags (when opening tag was omitted) and unclosed trailing blocks.
 */
export function stripReasoningOutput(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(
    /<(think|thought|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi,
    '',
  );

  // If an orphan closing reasoning tag remains (model omitted opening tag), discard everything before it
  const orphanCloseMatches = [
    ...text.matchAll(/<\/(?:think|thought|thinking|reasoning)\s*>/gi),
  ];
  if (orphanCloseMatches.length > 0) {
    const last = orphanCloseMatches[orphanCloseMatches.length - 1];
    if (last.index !== undefined) {
      text = text.slice(last.index + last[0].length);
    }
  }

  // Strip any unclosed opening reasoning tag and trailing thoughts
  text = text.replace(
    /<(think|thought|thinking|reasoning)\b[^>]*>[\s\S]*$/gi,
    '',
  );

  return text.trim();
}

/**
 * Checks whether a parsed raw slide chunk has genuine presentation content
 * rather than placeholder dots, stub tags, or leaked meta-instructions.
 */
export function isSubstantiveSlide(slideMd: string): boolean {
  if (!slideMd || typeof slideMd !== 'string') return false;
  const withoutComments = slideMd.replace(/<!--[\s\S]*?-->/g, '').trim();

  if (withoutComments.length < 25) return false;
  if (/^\.{2,}$/.test(withoutComments)) return false;
  if (/^wrapper with\b/i.test(withoutComments)) return false;
  if (/^#+\s*(?:slide|slajd)\s*\d*\s*$/i.test(withoutComments)) return false;

  const hasVisualOrTable =
    /```(?:chart|chart-bar|chart-line|chart-pie|chart-doughnut|metrics|kpi|metric_card|kpi_grid|process|timeline|process_flow|comparison|cards|card|illustration|visual|infographic|mermaid)/i.test(
      withoutComments,
    ) || /(?:^|\n)\|[^\n]+\|\s*\n\|?\s*:?-{2,}:?/m.test(withoutComments);

  if (hasVisualOrTable) return true;

  const lines = withoutComments
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const headingMatch = lines[0]?.match(/^#{1,3}\s+(.+)$/);
  if (headingMatch) {
    const headingText = headingMatch[1].trim();
    const isGenericHeading = /^(?:slide|slajd|title|tytuł)\s*\d*$/i.test(
      headingText,
    );
    if (!isGenericHeading && lines.length >= 2) return true;
    if (lines.length >= 3) return true;
    return false;
  }

  return lines.length >= 2 && withoutComments.length >= 45;
}

/**
 * Strips wrapper tags (<presentation_update>, <presentation_suggestions>, <think>) cleanly.
 */
export function stripDeckWrappers(raw: string): string {
  if (!raw) return '';
  return stripReasoningOutput(raw)
    .replace(/<presentation_update(?:\s+title="[^"]*")?>/gi, '')
    .replace(/<\/presentation_update>/gi, '')
    .replace(
      /<presentation_suggestions[\s\S]*?(?:<\/presentation_suggestions>|$)/gi,
      '',
    )
    .replace(/<note_update(?:\s+title="[^"]*")?>/gi, '')
    .replace(/<\/note_update>/gi, '')
    .replace(/<note_suggestions[\s\S]*?(?:<\/note_suggestions>|$)/gi, '')
    .trim();
}

function getFenceToggle(trimmedLine: string): '```' | '~~~' | null {
  if (trimmedLine.startsWith('```')) return '```';
  if (trimmedLine.startsWith('~~~')) return '~~~';
  return null;
}

/**
 * Splits a presentation markdown string into slide chunks, respecting fenced code blocks
 * so horizontal rules inside code examples never split a slide.
 */
export function splitDeckIntoRawSlides(rawContent: string): string[] {
  const cleaned = stripDeckWrappers(rawContent).replace(/\r\n/g, '\n');
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const rawSlides: string[] = [];
  let buffer: string[] = [];
  let activeFence: '```' | '~~~' | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fence = getFenceToggle(trimmed);
    if (fence) {
      if (!activeFence) activeFence = fence;
      else if (activeFence === fence) activeFence = null;
    }

    if (!activeFence && /^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      const joined = buffer.join('\n').trim();
      if (joined.length > 0) {
        rawSlides.push(joined);
      }
      buffer = [];
    } else {
      buffer.push(line);
    }
  }

  const tail = buffer.join('\n').trim();
  if (tail.length > 0) {
    rawSlides.push(tail);
  }

  if (rawSlides.length > 1) {
    return rawSlides.slice(0, MAX_SLIDES);
  }

  // Fallback split by top-level H1 headings outside fenced code blocks
  const h1Chunks: string[] = [];
  let current: string[] = [];
  activeFence = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fence = getFenceToggle(trimmed);
    if (fence) {
      if (!activeFence) activeFence = fence;
      else if (activeFence === fence) activeFence = null;
    }

    if (
      !activeFence &&
      /^#\s+/.test(trimmed) &&
      current.join('\n').trim().length > 0
    ) {
      h1Chunks.push(current.join('\n').trim());
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.join('\n').trim().length > 0) {
    h1Chunks.push(current.join('\n').trim());
  }

  if (h1Chunks.length > 1) {
    return h1Chunks.slice(0, MAX_SLIDES);
  }

  return rawSlides.length > 0 ? rawSlides.slice(0, MAX_SLIDES) : [cleaned];
}

/**
 * Splits markdown by H2 headings outside code blocks (used as fallback for note/report artifacts).
 */
export function splitMarkdownByH2OutsideCode(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const chunks: string[] = [];
  let current: string[] = [];
  let activeFence: '```' | '~~~' | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fence = getFenceToggle(trimmed);
    if (fence) {
      if (!activeFence) activeFence = fence;
      else if (activeFence === fence) activeFence = null;
    }
    if (
      !activeFence &&
      /^##\s+/.test(trimmed) &&
      current.join('\n').trim().length > 0
    ) {
      chunks.push(current.join('\n').trim());
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.join('\n').trim().length > 0) {
    chunks.push(current.join('\n').trim());
  }
  return chunks.slice(0, MAX_SLIDES);
}

/**
 * Renumbers raw research citation indices to compact 1-based per-deck indices,
 * preserving non-presentation fenced code blocks and inline code spans.
 */
export function remapCitationsToLocalIndices(
  rawContent: string,
  sources: any[],
): { content: string; citedSources: any[] } {
  if (!rawContent || !Array.isArray(sources) || sources.length === 0) {
    return { content: rawContent || '', citedSources: [] };
  }

  const segments = rawContent.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  const shouldProcessSegment = (seg: string, idx: number): boolean => {
    if (idx % 2 === 0) return true;
    if (!seg.startsWith('```')) return false;
    const langMatch = seg.match(/^```([a-zA-Z0-9_-]+)/);
    const lang = (langMatch?.[1] || '').toLowerCase();
    return PRESENTATION_FENCE_LANGS.has(lang);
  };

  const bracketRegex = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
  const sourceIndexRegex = /"sourceIndex"\s*:\s*(\d+)/g;

  const orderedOriginalIndices: number[] = [];
  const seen = new Set<number>();
  const registerIndex = (n: number) => {
    if (Number.isFinite(n) && n >= 1 && n <= sources.length && !seen.has(n)) {
      seen.add(n);
      orderedOriginalIndices.push(n);
    }
  };

  segments.forEach((seg, idx) => {
    if (!shouldProcessSegment(seg, idx)) return;

    const matches: { index: number; nums: number[] }[] = [];
    let m: RegExpExecArray | null;
    bracketRegex.lastIndex = 0;
    while ((m = bracketRegex.exec(seg)) !== null) {
      const nums = m[1]
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !isNaN(n));
      matches.push({ index: m.index, nums });
    }
    sourceIndexRegex.lastIndex = 0;
    while ((m = sourceIndexRegex.exec(seg)) !== null) {
      matches.push({ index: m.index, nums: [parseInt(m[1], 10)] });
    }
    matches.sort((a, b) => a.index - b.index);
    matches.forEach((mm) => mm.nums.forEach(registerIndex));
  });

  if (orderedOriginalIndices.length === 0) {
    return { content: rawContent, citedSources: [] };
  }

  const oldToNew = new Map<number, number>();
  orderedOriginalIndices.forEach((orig, idx) => oldToNew.set(orig, idx + 1));

  const remappedSegments = segments.map((seg, idx) => {
    if (!shouldProcessSegment(seg, idx)) return seg;

    let updated = seg.replace(bracketRegex, (_full, group: string) => {
      const newNums = group
        .split(',')
        .map((s) => s.trim())
        .map((n) => {
          const parsed = parseInt(n, 10);
          return oldToNew.has(parsed) ? String(oldToNew.get(parsed)) : n;
        });
      return `[${newNums.join(', ')}]`;
    });

    updated = updated.replace(sourceIndexRegex, (_full, num: string) => {
      const parsed = parseInt(num, 10);
      const newNum = oldToNew.get(parsed);
      return `"sourceIndex": ${newNum !== undefined ? newNum : num}`;
    });

    updated = updated.replace(
      /"sourceCitations"\s*:\s*\[([^\]]*)\]/g,
      (_full, inner: string) => {
        const mapped = inner
          .split(',')
          .map((item) => {
            const parsed = parseInt(item.trim(), 10);
            if (isNaN(parsed)) return item.trim();
            return String(oldToNew.get(parsed) ?? parsed);
          })
          .filter(Boolean);
        return `"sourceCitations": [${mapped.join(', ')}]`;
      },
    );

    return updated;
  });

  const citedSources = orderedOriginalIndices.map((i) => sources[i - 1]);
  return { content: remappedSegments.join(''), citedSources };
}

const isBareLabelLine = (line: string): boolean =>
  /^[a-z][a-z0-9_-]{2,40}$/.test(line.trim());

const stripBareLabelLines = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !isBareLabelLine(line))
    .join('\n');

const looksLikeStrayBlockJson = (obj: any): boolean =>
  !!obj &&
  typeof obj === 'object' &&
  (Array.isArray(obj.series) ||
    Array.isArray(obj.columns) ||
    Array.isArray(obj.rows) ||
    Array.isArray(obj.steps) ||
    Array.isArray(obj.cards) ||
    Array.isArray(obj.metrics) ||
    (typeof obj.type === 'string' &&
      'title' in obj &&
      ('data' in obj || 'icon' in obj || 'badge' in obj)));

const stripEmbeddedBlockJson = (text: string): string => {
  let result = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '{') {
      result += text[i];
      i++;
      continue;
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    let j = i;
    for (; j < text.length; j++) {
      const ch = text[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    const span = text.slice(i, j);
    let matched = false;
    try {
      matched = looksLikeStrayBlockJson(JSON.parse(span));
    } catch {
      matched =
        /^\{\s*"type"\s*:\s*"(chart|bar|line|pie|doughnut|table|cards?|metrics|kpi|process|comparison|illustration|visual|infographic|vector_infographic)"/.test(
          span,
        );
    }
    if (matched) {
      i = j;
      continue;
    }
    result += text[i];
    i++;
  }
  return result;
};

const stripStrayBlockTags = (text: string): string =>
  stripBareLabelLines(stripEmbeddedBlockJson(text));

const numericValueSchema = z
  .union([z.number(), z.string()])
  .transform((val) => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
    const cleaned = val.replace(/[,\s%$€£]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : NaN;
  });

const rawChartSchema = z.object({
  type: z.enum(['bar', 'line', 'pie', 'doughnut']).optional().default('bar'),
  title: z.string().max(240).optional(),
  xAxisLabel: z.string().max(120).optional(),
  yAxisLabel: z.string().max(120).optional(),
  unit: z.string().max(40).optional(),
  series: z
    .array(
      z.object({
        name: z.string().max(120).optional().default('Series'),
        color: z.string().max(32).optional(),
        data: z
          .array(
            z.object({
              label: z.union([z.string(), z.number()]).transform(String),
              value: numericValueSchema,
              sourceIndex: z.number().int().positive().optional(),
              exactQuote: z.string().max(600).optional(),
              unit: z.string().max(40).optional(),
              color: z.string().max(32).optional(),
            }),
          )
          .max(MAX_DATA_POINTS),
      }),
    )
    .max(MAX_SERIES),
  sourceCitations: z.array(z.number().int().positive()).max(20).optional(),
  verifiedFromSearch: z.boolean().optional(),
});

function normalizeChartObject(
  rawObj: any,
  fenceSubtype?: string,
): GroundedChartData | null {
  if (!rawObj || typeof rawObj !== 'object') return null;

  const normalizedType =
    fenceSubtype && ['bar', 'line', 'pie', 'doughnut'].includes(fenceSubtype)
      ? fenceSubtype
      : rawObj.type;

  const candidate = {
    ...rawObj,
    type: ['bar', 'line', 'pie', 'doughnut'].includes(normalizedType)
      ? normalizedType
      : 'bar',
  };

  const parsed = rawChartSchema.safeParse(candidate);
  if (!parsed.success) return null;

  const validSeries: GroundedChartSeries[] = parsed.data.series
    .map((s) => ({
      name: s.name,
      color: s.color,
      data: s.data
        .filter((pt) => Number.isFinite(pt.value) && pt.label.trim().length > 0)
        .slice(0, MAX_DATA_POINTS) as GroundedDataPoint[],
    }))
    .filter((s) => s.data.length > 0)
    .slice(0, MAX_SERIES);

  if (validSeries.length === 0) return null;

  return {
    type: parsed.data.type,
    title: parsed.data.title,
    xAxisLabel: parsed.data.xAxisLabel,
    yAxisLabel: parsed.data.yAxisLabel,
    unit: parsed.data.unit,
    series: validSeries,
    sourceCitations: parsed.data.sourceCitations,
    verifiedFromSearch: parsed.data.verifiedFromSearch,
  };
}

function normalizeMetricsBlock(
  rawObj: any,
  fallbackTitle: string,
): VisualBlockData | null {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const rawList = Array.isArray(rawObj.metrics)
    ? rawObj.metrics
    : Array.isArray(rawObj.items)
      ? rawObj.items
      : rawObj.label && rawObj.value !== undefined
        ? [rawObj]
        : null;

  if (!rawList || rawList.length === 0) return null;

  const metrics: MetricItem[] = rawList
    .slice(0, MAX_VISUAL_ITEMS)
    .map((m: any) => ({
      label: String(m?.label || m?.title || 'Metric').slice(0, 120),
      value: String(m?.value ?? '').slice(0, 60),
      delta: m?.delta ? String(m.delta).slice(0, 60) : undefined,
      detail:
        m?.detail || m?.description
          ? String(m.detail || m.description).slice(0, 220)
          : undefined,
      sourceIndex:
        typeof m?.sourceIndex === 'number' && m.sourceIndex > 0
          ? m.sourceIndex
          : undefined,
    }))
    .filter((m: MetricItem) => m.value.trim().length > 0);

  if (metrics.length === 0) return null;

  return {
    type: metrics.length === 1 ? 'metric_card' : 'kpi_grid',
    title: String(rawObj.title || fallbackTitle).slice(0, 160),
    badge: rawObj.badge ? String(rawObj.badge).slice(0, 60) : undefined,
    description: rawObj.description
      ? String(rawObj.description).slice(0, 280)
      : undefined,
    metrics,
  };
}

function normalizeProcessBlock(
  rawObj: any,
  fallbackTitle: string,
): VisualBlockData | null {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const rawSteps = Array.isArray(rawObj.steps)
    ? rawObj.steps
    : Array.isArray(rawObj.stages)
      ? rawObj.stages
      : null;

  if (!rawSteps || rawSteps.length === 0) return null;

  const steps = rawSteps
    .slice(0, MAX_VISUAL_ITEMS)
    .map((s: any) => ({
      label: String(s?.label || s?.title || 'Step').slice(0, 120),
      desc: String(s?.desc || s?.description || '').slice(0, 300),
      meta: s?.meta ? String(s.meta).slice(0, 60) : undefined,
    }))
    .filter((s: { label: string }) => s.label.trim().length > 0);

  if (steps.length === 0) return null;

  return {
    type: 'process_flow',
    title: String(rawObj.title || fallbackTitle).slice(0, 160),
    badge: rawObj.badge ? String(rawObj.badge).slice(0, 60) : undefined,
    description: rawObj.description
      ? String(rawObj.description).slice(0, 280)
      : undefined,
    steps,
  };
}

function normalizeComparisonBlock(
  rawObj: any,
  fallbackTitle: string,
): VisualBlockData | null {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const rawCols = Array.isArray(rawObj.columns)
    ? rawObj.columns
    : Array.isArray(rawObj.sides)
      ? rawObj.sides
      : null;

  if (!rawCols || rawCols.length < 2) return null;

  const columns = rawCols.slice(0, 2).map((col: any) => ({
    title: String(col?.title || 'Option').slice(0, 120),
    badge: col?.badge ? String(col.badge).slice(0, 60) : undefined,
    items: Array.isArray(col?.items)
      ? col.items
          .slice(0, MAX_VISUAL_ITEMS)
          .map((item: any) => String(item).slice(0, 220))
          .filter((x: string) => x.trim().length > 0)
      : [],
  }));

  if (columns.every((c: { items: string[] }) => c.items.length === 0)) {
    return null;
  }

  return {
    type: 'comparison',
    title: String(rawObj.title || fallbackTitle).slice(0, 160),
    description: rawObj.description
      ? String(rawObj.description).slice(0, 280)
      : undefined,
    columns,
  };
}

function normalizeGenericVisualBlock(
  rawObj: any,
  fallbackTitle: string,
): VisualBlockData | null {
  if (!rawObj || typeof rawObj !== 'object') return null;

  if (
    Array.isArray(rawObj.metrics) ||
    rawObj.type === 'metric_card' ||
    rawObj.type === 'kpi_grid'
  ) {
    const metricsBlock = normalizeMetricsBlock(rawObj, fallbackTitle);
    if (metricsBlock) return metricsBlock;
  }

  if (Array.isArray(rawObj.columns) && rawObj.columns.length >= 2) {
    const compBlock = normalizeComparisonBlock(rawObj, fallbackTitle);
    if (compBlock) return compBlock;
  }

  if (Array.isArray(rawObj.steps) && rawObj.steps.length > 0) {
    const procBlock = normalizeProcessBlock(rawObj, fallbackTitle);
    if (procBlock) return procBlock;
  }

  const safeLicenseUrl = sanitizeExternalUrl(rawObj?.licenseInfo?.sourceUrl);
  const licenseInfo =
    rawObj?.licenseInfo && typeof rawObj.licenseInfo === 'object'
      ? {
          license: String(rawObj.licenseInfo.license || 'CC0').slice(0, 80),
          author: rawObj.licenseInfo.author
            ? String(rawObj.licenseInfo.author).slice(0, 120)
            : undefined,
          sourceUrl: safeLicenseUrl || undefined,
        }
      : undefined;

  const cards = Array.isArray(rawObj.cards)
    ? rawObj.cards.slice(0, MAX_VISUAL_ITEMS).map((c: any) => ({
        title: String(c?.title || 'Concept').slice(0, 120),
        description: c?.description
          ? String(c.description).slice(0, 280)
          : undefined,
        impact: c?.impact ? String(c.impact).slice(0, 100) : undefined,
        icon: c?.icon ? String(c.icon).slice(0, 40) : undefined,
      }))
    : undefined;

  const validType =
    rawObj.type === 'process_flow' ||
    rawObj.type === 'metric_card' ||
    rawObj.type === 'kpi_grid' ||
    rawObj.type === 'cards' ||
    rawObj.type === 'comparison' ||
    rawObj.type === 'public_domain_image'
      ? rawObj.type
      : cards && cards.length > 0
        ? 'cards'
        : 'vector_infographic';

  return {
    type: validType,
    title: String(rawObj.title || fallbackTitle).slice(0, 160),
    badge: rawObj.badge ? String(rawObj.badge).slice(0, 60) : undefined,
    icon: rawObj.icon ? String(rawObj.icon).slice(0, 40) : undefined,
    description: rawObj.description
      ? String(rawObj.description).slice(0, 320)
      : undefined,
    cards,
    licenseInfo,
  };
}

function inferSlideLayout(params: {
  index: number;
  total: number;
  charts: GroundedChartData[];
  visuals: VisualBlockData[];
  mermaidDiagrams: string[];
  bodyMarkdown: string;
}): SlideLayout {
  const { index, total, charts, visuals, mermaidDiagrams, bodyMarkdown } =
    params;
  const hasTable = /(?:^|\n)\|[^\n]+\|\s*\n\|?\s*:?-{2,}:?/m.test(bodyMarkdown);
  const bodyWords = bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;

  if (
    index === 0 &&
    charts.length === 0 &&
    visuals.length === 0 &&
    mermaidDiagrams.length === 0 &&
    !hasTable &&
    bodyWords <= 60
  ) {
    return 'hero';
  }

  if (visuals.some((v) => v.type === 'comparison')) {
    return 'two-column';
  }

  if (
    visuals.some((v) => v.type === 'kpi_grid' || v.type === 'metric_card') &&
    charts.length === 0
  ) {
    return 'kpi';
  }

  if (visuals.some((v) => v.type === 'process_flow') && charts.length === 0) {
    return 'timeline';
  }

  if (mermaidDiagrams.length > 0) {
    return bodyWords > 15 ? 'split' : 'diagram';
  }

  if (charts.length > 0) {
    return bodyWords > 12 ? 'split' : 'content';
  }

  if (hasTable && bodyWords < 90) {
    return 'table';
  }

  if (visuals.length > 0 && bodyWords > 15) {
    return 'split';
  }

  if (
    index === total - 1 &&
    total >= 3 &&
    charts.length === 0 &&
    !hasTable &&
    mermaidDiagrams.length === 0
  ) {
    return 'closing';
  }

  return 'content';
}

export interface ParseSlidesOptions {
  fallbackTitle?: string;
  slideLabelTemplate?: string;
  fallbackTopicTemplate?: string;
  fallbackIntroTitle?: string;
  fallbackMetricTitle?: string;
  fallbackCardsTitle?: string;
  fallbackProcessTitle?: string;
  fallbackComparisonTitle?: string;
  allowH2Fallback?: boolean;
}

/**
 * Parses deck markdown into structured slide objects used by both the 16:9 Canvas and PPTX exporter.
 */
export function parseSlidesFromMarkdown(
  rawContent: string,
  options: ParseSlidesOptions = {},
): ParsedSlide[] {
  const {
    fallbackTitle = 'Presentation',
    slideLabelTemplate = 'Slide {number}',
    fallbackTopicTemplate = 'Topic {number}',
    fallbackIntroTitle = 'Introduction',
    fallbackMetricTitle = 'Key Metrics',
    fallbackCardsTitle = 'Key Concepts',
    fallbackProcessTitle = 'Process Flow',
    fallbackComparisonTitle = 'Comparison',
    allowH2Fallback = false,
  } = options;

  const cleanedContent = stripDeckWrappers(rawContent || '');
  if (!cleanedContent) {
    return [];
  }

  let rawChunks = splitDeckIntoRawSlides(cleanedContent);
  if (allowH2Fallback && rawChunks.length <= 1) {
    const h2Chunks = splitMarkdownByH2OutsideCode(cleanedContent);
    if (h2Chunks.length > 1) {
      rawChunks = h2Chunks;
    }
  }

  if (rawChunks.length === 0) {
    rawChunks = [cleanedContent];
  }

  return rawChunks.map((chunk, idx) => {
    let working = chunk;
    let explicitLayout: SlideLayout | null = null;

    // Extract optional layout directive <!-- layout: split -->
    const layoutMatch = working.match(/<!--\s*layout\s*:\s*([a-z-]+)\s*-->/i);
    if (layoutMatch) {
      const candidate = layoutMatch[1].trim().toLowerCase() as SlideLayout;
      if (ALLOWED_LAYOUTS.has(candidate)) {
        explicitLayout = candidate;
      }
      working = working
        .replace(/<!--\s*layout\s*:\s*[a-z-]+\s*-->/gi, '')
        .trim();
    }

    // Extract speaker notes from <!-- speaker: ... --> or <!-- notes: ... -->
    const noteMatches: string[] = [];
    working = working
      .replace(
        /<!--\s*(?:speaker|notes?)\s*:\s*([\s\S]*?)-->/gi,
        (_, noteText) => {
          if (noteText && noteText.trim()) {
            noteMatches.push(noteText.trim());
          }
          return '';
        },
      )
      .trim();

    // Extract charts
    const charts: GroundedChartData[] = [];
    const visuals: VisualBlockData[] = [];
    const mermaidDiagrams: string[] = [];

    const chartRegex =
      /```(chart(?:-(?:bar|line|pie|doughnut))?)\s*([\s\S]*?)```/gi;
    working = working
      .replace(chartRegex, (_full, langTag: string, jsonText: string) => {
        const subType = langTag.toLowerCase().replace(/^chart-?/, '');
        const parsedObj = safeJsonParseWithRepair(jsonText);
        const normalizedChart = normalizeChartObject(parsedObj, subType);
        if (normalizedChart) {
          const totalPts = normalizedChart.series.reduce(
            (sum, s) => sum + s.data.length,
            0,
          );
          if (totalPts >= 2) {
            charts.push(normalizedChart);
          } else if (totalPts === 1) {
            const pt = normalizedChart.series[0].data[0];
            visuals.push({
              type: 'metric_card',
              title: normalizedChart.title || fallbackMetricTitle,
              metrics: [
                {
                  label: pt.label,
                  value: `${pt.value}${pt.unit || normalizedChart.unit ? ` ${pt.unit || normalizedChart.unit}` : ''}`,
                  detail: pt.exactQuote,
                  sourceIndex: pt.sourceIndex,
                },
              ],
            });
          }
        }
        return '';
      })
      .trim();

    // Extract metrics / kpi blocks
    const metricsRegex =
      /```(?:metrics|kpi|metric_card|kpi_grid)\s*([\s\S]*?)```/gi;
    working = working
      .replace(metricsRegex, (_full, jsonText: string) => {
        const parsedObj = safeJsonParseWithRepair(jsonText);
        const block = normalizeMetricsBlock(parsedObj, fallbackMetricTitle);
        if (block) visuals.push(block);
        return '';
      })
      .trim();

    // Extract process / timeline blocks
    const processRegex =
      /```(?:process|timeline|process_flow)\s*([\s\S]*?)```/gi;
    working = working
      .replace(processRegex, (_full, jsonText: string) => {
        const parsedObj = safeJsonParseWithRepair(jsonText);
        const block = normalizeProcessBlock(parsedObj, fallbackProcessTitle);
        if (block) visuals.push(block);
        return '';
      })
      .trim();

    // Extract comparison blocks
    const comparisonRegex = /```comparison\s*([\s\S]*?)```/gi;
    working = working
      .replace(comparisonRegex, (_full, jsonText: string) => {
        const parsedObj = safeJsonParseWithRepair(jsonText);
        const block = normalizeComparisonBlock(
          parsedObj,
          fallbackComparisonTitle,
        );
        if (block) visuals.push(block);
        return '';
      })
      .trim();

    // Extract generic visual / infographic blocks
    const visualRegex =
      /```(?:illustration|visual|infographic)\s*([\s\S]*?)```/gi;
    working = working
      .replace(visualRegex, (_full, jsonText: string) => {
        const parsedObj = safeJsonParseWithRepair(jsonText);
        const block = normalizeGenericVisualBlock(
          parsedObj,
          fallbackCardsTitle,
        );
        if (block) visuals.push(block);
        return '';
      })
      .trim();

    // Extract cards blocks
    const cardsRegex =
      /(?:```(?:cards|card)\s*([\s\S]*?)```|`cards\s*(\{[\s\S]*?\})`)/gi;
    working = working
      .replace(cardsRegex, (_full, fencedJson: string, inlineJson: string) => {
        const parsedObj = safeJsonParseWithRepair(fencedJson || inlineJson);
        const block = normalizeGenericVisualBlock(
          parsedObj ? { ...parsedObj, type: 'cards' } : null,
          fallbackCardsTitle,
        );
        if (block) visuals.push(block);
        return '';
      })
      .trim();

    // Extract Mermaid diagrams instead of stripping them
    const mermaidRegex =
      /(?:```mermaid\s*([\s\S]*?)```|:::mermaid\s*([\s\S]*?):::)/gi;
    working = working
      .replace(
        mermaidRegex,
        (_full, fencedCode: string, containerCode: string) => {
          const code = (fencedCode || containerCode || '').trim();
          if (code && mermaidDiagrams.length < MAX_MERMAID_DIAGRAMS) {
            mermaidDiagrams.push(code.slice(0, MAX_MERMAID_CHARS));
          }
          return '';
        },
      )
      .trim();

    // Convert JSON table blocks into native Markdown tables
    const tableRegex =
      /(?:```table\s*([\s\S]*?)```|`table\s*(\{[\s\S]*?\})`)/gi;
    working = working
      .replace(tableRegex, (_full, fencedJson: string, inlineJson: string) => {
        const parsedObj = safeJsonParseWithRepair(fencedJson || inlineJson);
        if (
          parsedObj &&
          Array.isArray(parsedObj.columns) &&
          Array.isArray(parsedObj.rows) &&
          parsedObj.columns.length > 0
        ) {
          const cols: string[] = parsedObj.columns.slice(0, 10).map(String);
          const mdHeader = `| ${cols.join(' | ')} |\n| ${cols.map(() => '---').join(' | ')} |`;
          const mdRows = parsedObj.rows
            .slice(0, 20)
            .map(
              (r: any) =>
                `| ${cols
                  .map((c, cIdx) => {
                    if (Array.isArray(r)) return String(r[cIdx] ?? '');
                    return String(r?.[c] ?? '');
                  })
                  .join(' | ')} |`,
            )
            .join('\n');
          return `\n\n${mdHeader}\n${mdRows}\n\n`;
        }
        return '';
      })
      .trim();

    // Extract Title and Subtitle
    let slideTitle = slideLabelTemplate.replace('{number}', String(idx + 1));
    let subtitle: string | undefined;
    let titleFound = false;

    const lines = working.split('\n');
    const keptLines: string[] = [];

    for (const line of lines) {
      const t = line.trim();
      if (!titleFound && /^#{1,3}\s+/.test(t)) {
        slideTitle = t.replace(/^#{1,3}\s+/, '').trim();
        titleFound = true;
        continue;
      }
      if (
        titleFound &&
        !subtitle &&
        keptLines.every((l) => l.trim() === '') &&
        /^#{2,4}\s+/.test(t)
      ) {
        subtitle = t.replace(/^#{2,4}\s+/, '').trim();
        continue;
      }
      keptLines.push(line);
    }

    let body = keptLines
      .join('\n')
      .replace(/:::[a-zA-Z0-9_-]*/gi, '')
      .replace(/`cards\s*\{[\s\S]*?\}`/gi, '')
      .replace(/`table\s*\{[\s\S]*?\}`/gi, '')
      .trim();

    body = stripStrayBlockTags(body).trim();

    const isPlaceholderTitle =
      /^(?:slide\s*title|title|tytuł\s*slajdu|tytuł|slajd)\s*\d*$/i.test(
        slideTitle,
      );

    if (isPlaceholderTitle) {
      const firstBulletBold = body.match(/^[-*]\s+\*\*([^*]+)\*\*/m);
      if (firstBulletBold) {
        slideTitle = firstBulletBold[1].trim();
      } else if (subtitle) {
        slideTitle = subtitle;
        subtitle = undefined;
      } else {
        slideTitle =
          idx === 0
            ? fallbackTitle || fallbackIntroTitle
            : fallbackTopicTemplate.replace('{number}', String(idx + 1));
      }
    }

    // Collect citations from body, title, subtitle, charts, and visuals
    const citationSet = new Set<number>();
    const collectFromText = (txt?: string) => {
      if (!txt) return;
      const matches = txt.matchAll(/\[([\d,\s]+)\]/g);
      for (const m of matches) {
        m[1]
          .split(',')
          .map((n) => parseInt(n.trim(), 10))
          .filter((n) => !isNaN(n) && n > 0)
          .forEach((n) => citationSet.add(n));
      }
    };

    collectFromText(slideTitle);
    collectFromText(subtitle);
    collectFromText(body);
    charts.forEach((c) => {
      c.sourceCitations?.forEach((n) => {
        if (n > 0) citationSet.add(n);
      });
      c.series.forEach((s) =>
        s.data.forEach((d) => {
          if (d.sourceIndex && d.sourceIndex > 0)
            citationSet.add(d.sourceIndex);
        }),
      );
    });
    visuals.forEach((v) => {
      collectFromText(v.title);
      collectFromText(v.description);
      v.metrics?.forEach((m) => {
        collectFromText(m.label);
        collectFromText(m.delta);
        collectFromText(m.detail);
        if (m.sourceIndex && m.sourceIndex > 0) citationSet.add(m.sourceIndex);
      });
      v.columns?.forEach((col) => {
        collectFromText(col.title);
        collectFromText(col.badge);
        col.items?.forEach((item) => collectFromText(item));
      });
      v.cards?.forEach((card) => {
        collectFromText(card.title);
        collectFromText(card.description);
        collectFromText(card.impact);
      });
      v.steps?.forEach((step) => {
        collectFromText(step.label);
        collectFromText(step.desc);
        collectFromText(step.meta);
      });
    });

    const layout =
      explicitLayout ||
      inferSlideLayout({
        index: idx,
        total: rawChunks.length,
        charts,
        visuals,
        mermaidDiagrams,
        bodyMarkdown: body,
      });

    return {
      id: idx + 1,
      rawContent: chunk,
      title: slideTitle,
      subtitle,
      layout,
      bodyMarkdown: body,
      charts,
      visuals,
      mermaidDiagrams,
      speakerNotes: noteMatches.join('\n'),
      citations: Array.from(citationSet).sort((a, b) => a - b),
    };
  });
}

export function serializeSlidesToMarkdown(rawSlides: string[]): string {
  return rawSlides
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .join('\n\n---\n\n');
}

export function replaceSingleSlideInMarkdown(
  deckMarkdown: string,
  slideIndex: number,
  replacementSlideMarkdown: string,
): string {
  const slides = splitDeckIntoRawSlides(deckMarkdown);
  if (slides.length === 0) return stripDeckWrappers(replacementSlideMarkdown);
  const clampedIndex = Math.max(0, Math.min(slides.length - 1, slideIndex));
  const cleanReplacement =
    splitDeckIntoRawSlides(replacementSlideMarkdown)[0] ||
    stripDeckWrappers(replacementSlideMarkdown);
  const nextSlides = [...slides];
  nextSlides[clampedIndex] = cleanReplacement;
  return serializeSlidesToMarkdown(nextSlides);
}

export function deleteSlideInMarkdown(
  deckMarkdown: string,
  slideIndex: number,
): string {
  const slides = splitDeckIntoRawSlides(deckMarkdown);
  if (slides.length <= 1) return deckMarkdown;
  const nextSlides = slides.filter((_, idx) => idx !== slideIndex);
  return serializeSlidesToMarkdown(nextSlides);
}

export function moveSlideInMarkdown(
  deckMarkdown: string,
  slideIndex: number,
  direction: 'left' | 'right',
): string {
  const slides = splitDeckIntoRawSlides(deckMarkdown);
  const targetIndex = direction === 'left' ? slideIndex - 1 : slideIndex + 1;
  if (
    slideIndex < 0 ||
    slideIndex >= slides.length ||
    targetIndex < 0 ||
    targetIndex >= slides.length
  ) {
    return deckMarkdown;
  }
  const nextSlides = [...slides];
  const [item] = nextSlides.splice(slideIndex, 1);
  nextSlides.splice(targetIndex, 0, item);
  return serializeSlidesToMarkdown(nextSlides);
}

export function insertSlideAfterInMarkdown(
  deckMarkdown: string,
  afterIndex: number,
  newSlideMarkdown: string,
): string {
  const slides = splitDeckIntoRawSlides(deckMarkdown);
  const cleanNew = stripDeckWrappers(newSlideMarkdown);
  if (slides.length === 0) return cleanNew;
  const insertPos = Math.max(0, Math.min(slides.length, afterIndex + 1));
  const nextSlides = [...slides];
  nextSlides.splice(insertPos, 0, cleanNew);
  return serializeSlidesToMarkdown(nextSlides);
}
