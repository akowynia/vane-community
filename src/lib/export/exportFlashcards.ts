import { downloadBlob, sanitizeFilename } from '@/lib/export/bulkExportHelper';
import { FlashcardItem, FlashcardSetData } from '@/lib/types';

export type FlashcardExportFormat = 'csv' | 'tsv' | 'md' | 'json';

/**
 * Neutralizes potential spreadsheet formula injection (CWE-1236) in CSV cells.
 */
export function sanitizeCsvFormulaCell(value: string): string {
  const trimmed = value ?? '';
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

/**
 * Escapes a single CSV field according to RFC 4180 with formula-injection protection.
 */
export function escapeCsvField(value: string): string {
  const safe = sanitizeCsvFormulaCell(value);
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Formats a field for Anki tab-separated text import (#separator:tab, #html:true).
 */
function formatAnkiTsvField(value: string): string {
  const htmlSafe = (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\t/g, '    ')
    .replace(/\r?\n/g, '<br>');
  return htmlSafe;
}

export function buildFlashcardsCsv(deck: FlashcardSetData): string {
  const header = ['Front', 'Back', 'Tags'].map(escapeCsvField).join(',');
  const rows = deck.cards.map((card: FlashcardItem) => {
    const tagsStr = (card.tags || []).join(' ');
    return [
      escapeCsvField(card.front),
      escapeCsvField(card.back),
      escapeCsvField(tagsStr),
    ].join(',');
  });
  // Prepend UTF-8 BOM for proper Excel / spreadsheet character rendering
  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function buildFlashcardsAnkiTsv(deck: FlashcardSetData): string {
  const cleanDeck = (deck.deckName || 'Vane Study Deck')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  const headers = [
    '#separator:tab',
    '#html:true',
    `#deck:${cleanDeck}`,
    '#tags column:3',
  ];
  const rows = deck.cards.map((card: FlashcardItem) => {
    const front = formatAnkiTsvField(card.front);
    const back = formatAnkiTsvField(card.back);
    const tags = (card.tags || []).map((t) => t.replace(/\s+/g, '_')).join(' ');
    return `${front}\t${back}\t${tags}`;
  });
  return [...headers, ...rows].join('\n');
}

export function buildFlashcardsMarkdown(deck: FlashcardSetData): string {
  const lines: string[] = [
    `# ${deck.deckName || 'Flashcards'}`,
    '',
    `- **Cards:** ${deck.cards.length}`,
    `- **Style:** ${deck.style}`,
    ...(deck.focusAreas.length > 0
      ? [`- **Focus:** ${deck.focusAreas.join(', ')}`]
      : []),
    '',
    '---',
    '',
  ];

  deck.cards.forEach((card, idx) => {
    lines.push(`### ${idx + 1}. ${card.front}`);
    lines.push('');
    lines.push(card.back);
    if (card.tags && card.tags.length > 0) {
      lines.push('');
      lines.push(`*Tags:* ${card.tags.map((t) => `\`${t}\``).join(' ')}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  });

  return lines.join('\n');
}

export function buildFlashcardsJson(deck: FlashcardSetData): string {
  return JSON.stringify(
    {
      deckName: deck.deckName,
      style: deck.style,
      focusAreas: deck.focusAreas,
      createdAt: deck.createdAt,
      updatedAt: deck.updatedAt,
      cards: deck.cards.map((c) => ({
        front: c.front,
        back: c.back,
        tags: c.tags,
      })),
    },
    null,
    2,
  );
}

export function exportFlashcardsFile(
  deck: FlashcardSetData,
  format: FlashcardExportFormat,
): void {
  const baseName = sanitizeFilename(deck.deckName || 'flashcards');

  switch (format) {
    case 'csv': {
      const content = buildFlashcardsCsv(deck);
      downloadBlob(
        new Blob([content], { type: 'text/csv;charset=utf-8' }),
        `${baseName}.csv`,
      );
      break;
    }
    case 'tsv': {
      const content = buildFlashcardsAnkiTsv(deck);
      downloadBlob(
        new Blob([content], {
          type: 'text/tab-separated-values;charset=utf-8',
        }),
        `${baseName}_anki.txt`,
      );
      break;
    }
    case 'md': {
      const content = buildFlashcardsMarkdown(deck);
      downloadBlob(
        new Blob([content], { type: 'text/markdown;charset=utf-8' }),
        `${baseName}.md`,
      );
      break;
    }
    case 'json': {
      const content = buildFlashcardsJson(deck);
      downloadBlob(
        new Blob([content], { type: 'application/json;charset=utf-8' }),
        `${baseName}.json`,
      );
      break;
    }
  }
}
