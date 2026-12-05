import { stripThinkingFromArtifact } from './helpers';

export interface ArtifactSlide {
  id: number;
  rawContent: string;
  title: string;
  subtitle?: string;
  bodyMarkdown: string;
  charts: any[];
  visuals: any[];
  speakerNotes: string;
  citations: number[];
}

function extractCitations(text: string): number[] {
  const nums = new Set<number>();
  const matches = text.matchAll(/\[(\d+)\]/g);
  for (const m of matches) {
    const n = parseInt(m[1], 10);
    if (!isNaN(n) && n > 0) nums.add(n);
  }
  return Array.from(nums).sort((a, b) => a - b);
}

function splitMarkdownByH2(markdown: string): string[] {
  const lines = markdown.split('\n');
  const chunks: string[] = [];
  let current: string[] = [];
  let inCode = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
    }
    if (!inCode && /^##\s+/.test(trimmed) && current.join('\n').trim().length > 0) {
      chunks.push(current.join('\n').trim());
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.join('\n').trim().length > 0) {
    chunks.push(current.join('\n').trim());
  }
  return chunks;
}

/**
 * Parses Markdown content (with --- slide separators or H2 headings fallback)
 * into structured slide objects compatible with the PPTX generator and UI viewer.
 */
export function parseMarkdownToSlides(
  rawContent: string,
  fallbackTitle = 'Presentation',
): ArtifactSlide[] {
  const clean = stripThinkingFromArtifact(rawContent || '');
  if (!clean) {
    return [
      {
        id: 1,
        rawContent: `# ${fallbackTitle}`,
        title: fallbackTitle,
        bodyMarkdown: '',
        charts: [],
        visuals: [],
        speakerNotes: '',
        citations: [],
      },
    ];
  }

  // Split by explicit --- slide delimiters outside fenced code blocks
  const lines = clean.split('\n');
  const rawSlides: string[] = [];
  let buffer: string[] = [];
  let inCode = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
    }
    if (!inCode && /^---+$/.test(trimmed)) {
      if (buffer.join('\n').trim().length > 0) {
        rawSlides.push(buffer.join('\n').trim());
      }
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  if (buffer.join('\n').trim().length > 0) {
    rawSlides.push(buffer.join('\n').trim());
  }

  // Fallback to splitting by H2 headings when a standard report/note has no --- separators
  const slideBlocks =
    rawSlides.length > 1 ? rawSlides : splitMarkdownByH2(clean);

  const effectiveBlocks =
    slideBlocks.length > 0 ? slideBlocks : [`# ${fallbackTitle}\n\n${clean}`];

  return effectiveBlocks.map((block, index) => {
    let working = block;

    // Extract speaker notes from <!-- notes: ... -->
    const noteMatches: string[] = [];
    working = working.replace(
      /<!--\s*notes?\s*:\s*([\s\S]*?)-->/gi,
      (_, noteText) => {
        if (noteText && noteText.trim()) {
          noteMatches.push(noteText.trim());
        }
        return '';
      },
    );

    const blockLines = working.split('\n');
    let title = index === 0 ? fallbackTitle : `Slide ${index + 1}`;
    let subtitle: string | undefined;
    const bodyLines: string[] = [];
    let titleFound = false;

    for (const l of blockLines) {
      const t = l.trim();
      if (!titleFound && /^#{1,3}\s+/.test(t)) {
        title = t.replace(/^#{1,3}\s+/, '').trim();
        titleFound = true;
        continue;
      }
      if (
        titleFound &&
        !subtitle &&
        bodyLines.length === 0 &&
        /^#{2,4}\s+/.test(t)
      ) {
        subtitle = t.replace(/^#{2,4}\s+/, '').trim();
        continue;
      }
      bodyLines.push(l);
    }

    const bodyMarkdown = bodyLines.join('\n').trim();
    return {
      id: index + 1,
      rawContent: block,
      title,
      subtitle,
      bodyMarkdown,
      charts: [],
      visuals: [],
      speakerNotes: noteMatches.join('\n'),
      citations: extractCitations(block),
    };
  });
}
