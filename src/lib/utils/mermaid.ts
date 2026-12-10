/**
 * Utilities for normalizing and repairing LLM-generated Mermaid diagram syntax
 * prior to client-side or print-export rendering.
 */

interface FlowchartQuoteRule {
  pattern: RegExp;
  open: string;
  close: string;
}

const FLOWCHART_QUOTE_RULES: FlowchartQuoteRule[] = [
  // Quote unquoted subgraph titles: subgraph ID[Title] -> subgraph ID["Title"]
  {
    pattern: /(subgraph\s+[a-zA-Z0-9_-]+)\[([^"\]\r\n]+)\]/g,
    open: '["',
    close: '"]',
  },
  // Subroutine shapes [[...]] containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\[\[([^"\[\]\r\n]*[\(\)\/\\:–—\?,&%@][^"\[\]\r\n]*)\]\]/g,
    open: '[["',
    close: '"]]',
  },
  // Stadium shapes ([...]) containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\(\[([^"\[\]\(\)\r\n]*[\/\\:–—\?,&%@][^"\[\]\(\)\r\n]*)\]\)/g,
    open: '(["',
    close: '"])',
  },
  // Cylinder shapes [(...)] containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\[\(([^"\[\]\(\)\r\n]*[\/\\:–—\?,&%@][^"\[\]\(\)\r\n]*)\)\]/g,
    open: '[("',
    close: '")]',
  },
  // Circle shapes ((...)) containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\(\(([^"\(\)\r\n]*[\/\\:–—\?,&%@][^"\(\)\r\n]*)\)\)/g,
    open: '(("',
    close: '"))',
  },
  // Node labels in [...] containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\[([^"\[\]\r\n]*[\(\)\/\\:–—\?,&%@][^"\[\]\r\n]*)\]/g,
    open: '["',
    close: '"]',
  },
  // Node labels in {...} containing special characters
  {
    pattern:
      /(\b[a-zA-Z0-9_-]+)\{([^"\{\}\r\n]*[\(\)\/\\:–—\?,&%@][^"\{\}\r\n]*)\}/g,
    open: '{"',
    close: '"}',
  },
  // Edge labels containing special characters: -->|label| -> -->|"label"|
  {
    pattern:
      /(-->|---\>|==>|-.->|\.->)\|([^"\|\r\n]*[\(\)\/\\:–—\?,&%@][^"\|\r\n]*)\|/g,
    open: '|"',
    close: '"|',
  },
];

/**
 * Strips leading Mermaid directives (`%%{...}%%`) and `%%` comments to identify
 * the diagram type keyword (e.g. `flowchart`, `graph`, `sequenceDiagram`).
 */
export const detectMermaidDiagramType = (chart: string): string => {
  const withoutDirectives = chart.replace(/%%\{[\s\S]*?\}%%/g, '');
  const firstMeaningfulLine = withoutDirectives
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('%%'));

  if (!firstMeaningfulLine) {
    return '';
  }

  const match = firstMeaningfulLine.match(/^([a-zA-Z][a-zA-Z0-9_-]*)\b/);
  return match ? match[1].toLowerCase() : '';
};

/**
 * Normalizes fences, Unicode spaces/hyphens, and applies flowchart-specific label
 * quoting without mutating non-flowchart diagram types (e.g. sequenceDiagram).
 */
export const cleanMermaidChart = (chart: string): string => {
  let cleaned = (chart || '').trim();
  if (!cleaned) return '';

  if (cleaned.startsWith('```mermaid')) {
    cleaned = cleaned.replace(/^```mermaid\s*\n?/, '').replace(/\n?```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\w*\s*\n?/, '').replace(/\n?```$/, '');
  }
  cleaned = cleaned.trim();

  // Replace non-breaking spaces and non-breaking hyphens with standard ASCII characters
  cleaned = cleaned.replace(/\u00A0/g, ' ').replace(/\u2011/g, '-');

  const diagramType = detectMermaidDiagramType(cleaned);
  if (diagramType !== 'flowchart' && diagramType !== 'graph') {
    return cleaned;
  }

  for (const rule of FLOWCHART_QUOTE_RULES) {
    cleaned = cleaned.replace(
      rule.pattern,
      (match, prefix: string, label: string) => {
        const trimmed = label.trim();
        if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
          return match;
        }
        return `${prefix}${rule.open}${trimmed.replace(/"/g, "'")}${rule.close}`;
      },
    );
  }

  return cleaned;
};
