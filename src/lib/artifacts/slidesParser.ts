import { stripThinkingFromArtifact } from './helpers';
import { parseSlidesFromMarkdown } from '@/lib/presentation/slideParser';
import type { ParsedSlide } from '@/lib/presentation/types';

export interface ArtifactSlide extends ParsedSlide {}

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
        layout: 'hero',
        bodyMarkdown: '',
        charts: [],
        visuals: [],
        mermaidDiagrams: [],
        speakerNotes: '',
        citations: [],
      },
    ];
  }

  const parsed = parseSlidesFromMarkdown(clean, {
    fallbackTitle,
    allowH2Fallback: true,
  });

  if (parsed.length === 0) {
    return [
      {
        id: 1,
        rawContent: `# ${fallbackTitle}\n\n${clean}`,
        title: fallbackTitle,
        layout: 'content',
        bodyMarkdown: clean,
        charts: [],
        visuals: [],
        mermaidDiagrams: [],
        speakerNotes: '',
        citations: [],
      },
    ];
  }

  return parsed;
}
