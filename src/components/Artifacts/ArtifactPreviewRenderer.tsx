'use client';

import React, { useMemo, useState } from 'react';
import Markdown, { MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import {
  FileCheck2,
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  ArrowUpDown,
  MessageSquareText,
  Table2,
  Code2,
  Globe,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { ChatArtifactRecord } from '@/lib/types';
import {
  computeDocumentStats,
  extractMarkdownTables,
  sanitizeHtmlForSandbox,
} from '@/lib/artifacts/helpers';
import { getArtifactModeConfig } from '@/lib/artifacts/modes';
import { parseMarkdownToSlides } from '@/lib/artifacts/slidesParser';
import CodeBlock from '@/components/MessageRenderer/CodeBlock';
import MermaidBlock from '@/components/MessageRenderer/MermaidBlock';
import CalloutBlock from '@/components/MessageRenderer/CalloutBlock';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface NormalizedArtifactSource {
  index: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

function normalizeArtifactSources(
  rawSources: any[],
): NormalizedArtifactSource[] {
  if (!Array.isArray(rawSources)) return [];
  const list: NormalizedArtifactSource[] = [];
  rawSources.forEach((s, idx) => {
    const rawUrl = (s?.metadata?.url || s?.url || '').trim();
    const isHttp =
      rawUrl.startsWith('http://') || rawUrl.startsWith('https://');
    const url = isHttp ? rawUrl : '';
    const title = (
      s?.metadata?.title ||
      s?.metadata?.fileName ||
      s?.title ||
      url ||
      `Source ${idx + 1}`
    ).trim();
    let domain = '';
    if (url) {
      try {
        domain = new URL(url).hostname.replace(/^www\./, '');
      } catch {}
    }
    const snippet = (s?.content || s?.pageContent || s?.snippet || '').trim();
    if (title || url) {
      list.push({
        index: idx + 1,
        title,
        url,
        domain,
        snippet,
      });
    }
  });
  return list;
}

/**
 * Turns standalone [1], [2] citations outside code blocks into clickable Markdown links
 * referencing the artifact's grounded sources.
 */
function linkifyArtifactCitations(
  markdown: string,
  sources: NormalizedArtifactSource[],
): string {
  if (!markdown || sources.length === 0) return markdown;
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // preserve code blocks & inline code
      return seg.replace(
        /(?<![\\\]])\[(\d+(?:\s*,\s*\d+)*)\](?!\s*[\(:])/g,
        (full, group: string) => {
          const nums = group
            .split(',')
            .map((n) => parseInt(n.trim(), 10))
            .filter((n) => !isNaN(n) && n > 0);
          if (nums.length === 0) return full;

          const linked = nums.map((n) => {
            const src = sources.find((s) => s.index === n);
            if (src?.url) {
              return `[[${n}]](${src.url})`;
            }
            return `[${n}]`;
          });
          return linked.join('');
        },
      );
    })
    .join('');
}

export const safeMarkdownOptions: MarkdownToJSX.Options = {
  renderRule(next, node, renderChildren, state) {
    if (node.type === RuleType.codeInline) {
      return `\`${node.text ?? ''}\``;
    }
    if (node.type === RuleType.codeBlock) {
      if ((node.lang || '').toLowerCase() === 'mermaid') {
        return <MermaidBlock key={state.key} chart={node.text ?? ''} />;
      }
      return (
        <CodeBlock key={state.key} language={node.lang || ''}>
          {node.text ?? ''}
        </CodeBlock>
      );
    }
    return next();
  },
  overrides: {
    blockquote: {
      component: CalloutBlock,
    },
    table: {
      component: ({
        children,
        ...props
      }: React.TableHTMLAttributes<HTMLTableElement>) => (
        <div className="overflow-x-auto my-2 rounded-lg border border-light-200 dark:border-[#251f19]">
          <table className="w-full" {...props}>
            {children}
          </table>
        </div>
      ),
    },
    a: {
      component: ({
        href,
        children,
        ...props
      }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
        const cleanHref = (href || '').trim();
        const isSafe =
          cleanHref.startsWith('http://') ||
          cleanHref.startsWith('https://') ||
          cleanHref.startsWith('#');
        if (!isSafe) {
          return <span>{children}</span>;
        }
        const childText =
          typeof children === 'string'
            ? children
            : Array.isArray(children) && typeof children[0] === 'string'
              ? children[0]
              : '';
        const isCitationPill = /^\[\d+\]$/.test(childText.trim());
        if (isCitationPill) {
          return (
            <a
              href={cleanHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded bg-[#b8864d]/20 text-[#b8864d] hover:bg-[#b8864d]/35 no-underline font-mono text-[10px] font-semibold align-baseline transition"
              {...props}
            >
              {children}
            </a>
          );
        }
        return (
          <a
            href={cleanHref}
            target="_blank"
            rel="noopener noreferrer"
            {...props}
          >
            {children}
          </a>
        );
      },
    },
  },
};

export const ArtifactPreviewRenderer: React.FC<{
  artifact: ChatArtifactRecord;
  isStreaming?: boolean;
}> = ({ artifact, isStreaming = false }) => {
  const { t } = useTranslation();
  const content = artifact.content || '';
  const lang = (artifact.language || '').toLowerCase();
  const modeCfg = getArtifactModeConfig(artifact.mode);

  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [tableFilter, setTableFilter] = useState('');
  const [sortCol, setSortCol] = useState<{ idx: number; asc: boolean } | null>(
    null,
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [showRawCode, setShowRawCode] = useState(false);
  const [sourcesExpanded, setSourcesExpanded] = useState(true);

  const stats = useMemo(() => computeDocumentStats(content), [content]);
  const normalizedSources = useMemo(
    () => normalizeArtifactSources(artifact.sources || []),
    [artifact.sources],
  );
  const markdownWithCitations = useMemo(
    () => linkifyArtifactCitations(content, normalizedSources),
    [content, normalizedSources],
  );

  const extractedSheets = useMemo(
    () =>
      artifact.kind === 'table' || artifact.kind === 'spreadsheet'
        ? extractMarkdownTables(content)
        : [],
    [artifact.kind, content],
  );
  const slides = useMemo(
    () =>
      artifact.kind === 'presentation'
        ? parseMarkdownToSlides(content, artifact.title)
        : [],
    [artifact.kind, content, artifact.title],
  );

  const renderSourcesPanel = () => {
    if (normalizedSources.length === 0) return null;
    return (
      <div className="mt-4 rounded-xl border border-light-200 dark:border-[#2a231c] bg-light-primary/50 dark:bg-[#14110e] overflow-hidden">
        <button
          type="button"
          onClick={() => setSourcesExpanded((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-black dark:text-stone-200 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition"
        >
          <span className="inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#b8864d]" />
            <span>
              {t('artifacts.sourcesUsedTitle', {
                count: normalizedSources.length,
              }) || `Sources Used (${normalizedSources.length})`}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'w-3.5 h-3.5 transition',
              sourcesExpanded ? 'rotate-180' : 'rotate-0',
            )}
          />
        </button>
        {sourcesExpanded && (
          <div className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-light-200/70 dark:border-[#221c16] max-h-56 overflow-y-auto">
            {normalizedSources.map((src) => (
              <div
                key={src.index}
                className="flex items-start gap-2 text-[11px] py-1"
              >
                <span className="font-mono font-bold text-[#b8864d] shrink-0">
                  [{src.index}]
                </span>
                <div className="min-w-0 flex-1">
                  {src.url ? (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-black/90 dark:text-stone-200 hover:text-[#b8864d] break-words"
                    >
                      <span className="line-clamp-1">{src.title}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                    </a>
                  ) : (
                    <span className="font-medium text-black/80 dark:text-stone-300">
                      {src.title}
                    </span>
                  )}
                  {src.domain && (
                    <p className="text-[10px] text-black/50 dark:text-stone-500 font-mono truncate">
                      {src.domain}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (artifact.kind === 'diagram') {
    if (lang === 'svg' || content.trim().startsWith('<svg')) {
      return (
        <div>
          <iframe
            title={artifact.title}
            sandbox="allow-scripts"
            srcDoc={sanitizeHtmlForSandbox(content, true)}
            className="w-full h-80 rounded-xl border border-light-200 dark:border-[#2a241d] bg-white"
          />
          {renderSourcesPanel()}
        </div>
      );
    }
    return (
      <div>
        <MermaidBlock chart={content} />
        {renderSourcesPanel()}
      </div>
    );
  }

  if (
    artifact.kind === 'html' ||
    (artifact.kind === 'code' && lang === 'html')
  ) {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono text-stone-500 uppercase">
            HTML Sandbox Preview
          </span>
          <button
            type="button"
            onClick={() => setShowRawCode((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border border-light-200 dark:border-[#2a231c] text-black/70 dark:text-stone-300 hover:border-[#b8864d]/60"
          >
            <Code2 className="w-3 h-3" />
            <span>{showRawCode ? 'Preview' : 'HTML Source'}</span>
          </button>
        </div>
        {showRawCode ? (
          <CodeBlock language="html">{content}</CodeBlock>
        ) : (
          <iframe
            title={artifact.title}
            sandbox="allow-scripts"
            srcDoc={sanitizeHtmlForSandbox(content, false)}
            className="w-full h-80 rounded-xl border border-light-200 dark:border-[#2a241d] bg-white"
          />
        )}
        {renderSourcesPanel()}
      </div>
    );
  }

  if (artifact.kind === 'code' || artifact.kind === 'data') {
    let jsonStatus: 'valid' | 'invalid' | null = null;
    if (
      (artifact.kind === 'data' && (!lang || lang === 'json')) ||
      lang === 'json'
    ) {
      try {
        JSON.parse(content);
        jsonStatus = 'valid';
      } catch {
        jsonStatus = 'invalid';
      }
    }
    return (
      <div className="space-y-2">
        {jsonStatus && !isStreaming && (
          <div className="flex items-center justify-between text-[11px] px-2.5 py-1 rounded-lg bg-light-200/60 dark:bg-[#1a1511]">
            <span className="font-mono uppercase text-stone-500">
              {lang || 'json'}
            </span>
            <span
              className={cn(
                'font-semibold',
                jsonStatus === 'valid' ? 'text-emerald-500' : 'text-amber-500',
              )}
            >
              {jsonStatus === 'valid' ? 'Valid JSON' : 'JSON Syntax Warning'}
            </span>
          </div>
        )}
        <CodeBlock
          language={lang || (artifact.kind === 'data' ? 'json' : 'text')}
        >
          {content}
        </CodeBlock>
        {renderSourcesPanel()}
      </div>
    );
  }

  if (
    (artifact.kind === 'table' || artifact.kind === 'spreadsheet') &&
    extractedSheets.length > 0
  ) {
    const safeIdx = Math.min(activeSheetIdx, extractedSheets.length - 1);
    const currentSheet = extractedSheets[safeIdx];
    const query = tableFilter.trim().toLowerCase();

    let visibleRows = currentSheet.rows;
    if (query) {
      visibleRows = visibleRows.filter((row) =>
        row.some((cell) => cell.toLowerCase().includes(query)),
      );
    }
    if (sortCol !== null) {
      const { idx, asc } = sortCol;
      visibleRows = [...visibleRows].sort((a, b) => {
        const av = a[idx] ?? '';
        const bv = b[idx] ?? '';
        const an = Number(av);
        const bn = Number(bv);
        if (!isNaN(an) && !isNaN(bn) && av !== '' && bv !== '') {
          return asc ? an - bn : bn - an;
        }
        return asc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#b8864d]/10 border border-[#b8864d]/30">
          <div className="flex items-center gap-2 text-xs">
            <Table2 className="w-4 h-4 text-[#b8864d]" />
            <span className="font-semibold text-black dark:text-stone-100">
              {extractedSheets.length}{' '}
              {extractedSheets.length === 1 ? 'Sheet' : 'Sheets'}
            </span>
            <span className="text-black/60 dark:text-stone-400">
              • {visibleRows.length} rows × {currentSheet.headers.length} cols
            </span>
          </div>
          {!isStreaming && (
            <div className="flex items-center gap-1.5">
              <a
                href={`/api/artifacts/${artifact.id}/download?format=xlsx`}
                className="px-2 py-1 rounded-lg bg-[#b8864d] text-stone-950 text-[11px] font-semibold hover:brightness-110 transition inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>.xlsx</span>
              </a>
              <a
                href={`/api/artifacts/${artifact.id}/download?format=csv`}
                className="px-2 py-1 rounded-lg border border-light-200 dark:border-[#2e2720] text-[11px] font-mono font-semibold text-black/80 dark:text-stone-200 hover:border-[#b8864d]"
              >
                .csv
              </a>
            </div>
          )}
        </div>

        {extractedSheets.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {extractedSheets.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setActiveSheetIdx(idx);
                  setSortCol(null);
                }}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 border transition',
                  safeIdx === idx
                    ? 'border-[#b8864d] bg-[#b8864d]/20 text-black dark:text-[#f3d5ab]'
                    : 'border-light-200 dark:border-[#251f19] text-black/65 dark:text-stone-400',
                )}
              >
                {s.sheetName}
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            placeholder={
              t('artifacts.filterRowsPlaceholder') || 'Filter rows...'
            }
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-light-200 dark:border-[#2a231c] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border border-light-200 dark:border-[#251f19]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-light-200/70 dark:bg-[#1b1612] text-black dark:text-stone-100">
              <tr>
                {currentSheet.headers.map((hdr, idx) => (
                  <th
                    key={idx}
                    onClick={() =>
                      setSortCol((prev) =>
                        prev && prev.idx === idx
                          ? { idx, asc: !prev.asc }
                          : { idx, asc: true },
                      )
                    }
                    className="px-3 py-2 font-semibold border-b border-light-200 dark:border-[#2a231c] cursor-pointer select-none whitespace-nowrap hover:text-[#b8864d]"
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{hdr}</span>
                      <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-200/70 dark:divide-[#221c16]">
              {visibleRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-[#b8864d]/[0.05] text-black/85 dark:text-stone-200"
                >
                  {currentSheet.headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-1.5 whitespace-pre-wrap">
                      {row[cIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {renderSourcesPanel()}
      </div>
    );
  }

  if (artifact.kind === 'presentation' && slides.length > 0) {
    const safeSlideIdx = Math.min(slideIdx, slides.length - 1);
    const currentSlide = slides[safeSlideIdx];

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#b8864d]/10 border border-[#b8864d]/30">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-black dark:text-stone-100">
              Slide {safeSlideIdx + 1} / {slides.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeSlideIdx <= 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="p-1 rounded-lg border border-light-200 dark:border-[#2a231c] disabled:opacity-40 hover:border-[#b8864d]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safeSlideIdx >= slides.length - 1}
              onClick={() =>
                setSlideIdx((i) => Math.min(slides.length - 1, i + 1))
              }
              className="p-1 rounded-lg border border-light-200 dark:border-[#2a231c] disabled:opacity-40 hover:border-[#b8864d]"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            {!isStreaming && (
              <a
                href={`/api/artifacts/${artifact.id}/download?format=pptx`}
                className="px-2.5 py-1 rounded-lg bg-[#b8864d] text-stone-950 text-[11px] font-semibold hover:brightness-110 transition inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>.pptx</span>
              </a>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#b8864d]/35 bg-gradient-to-br from-[#191511] to-[#0f0c0a] text-stone-100 p-5 min-h-[240px] flex flex-col justify-between shadow-lg">
          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#f3d5ab] border-b border-[#b8864d]/30 pb-2">
              {currentSlide.title}
            </h3>
            {currentSlide.subtitle && (
              <p className="text-xs text-stone-400">{currentSlide.subtitle}</p>
            )}
            <div className="prose prose-sm prose-invert max-w-none text-stone-200 prose-li:my-0.5">
              <Markdown options={safeMarkdownOptions}>
                {linkifyArtifactCitations(
                  currentSlide.bodyMarkdown,
                  normalizedSources,
                )}
              </Markdown>
            </div>
          </div>
          <div className="pt-3 mt-4 border-t border-white/10 flex items-center justify-between text-[10px] text-stone-400">
            <span>{artifact.title}</span>
            <span>
              {safeSlideIdx + 1} / {slides.length}
            </span>
          </div>
        </div>

        {currentSlide.speakerNotes && (
          <div className="p-2.5 rounded-xl bg-light-200/60 dark:bg-[#191512] border border-light-200 dark:border-[#251f19] text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-[#b8864d] text-[11px]">
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>Speaker Notes</span>
            </div>
            <p className="text-black/75 dark:text-stone-300 leading-relaxed">
              {currentSlide.speakerNotes}
            </p>
          </div>
        )}
        {renderSourcesPanel()}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="p-2.5 rounded-xl bg-[#b8864d]/10 border border-[#b8864d]/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isStreaming ? (
            <Loader2 className="w-4 h-4 text-[#b8864d] animate-spin shrink-0" />
          ) : (
            <FileCheck2 className="w-4 h-4 text-[#b8864d] shrink-0" />
          )}
          <div className="text-[11px] min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-black dark:text-stone-100 truncate">
                {t(modeCfg.labelKey) || modeCfg.label}
              </span>
              <span className="font-mono text-[10px] uppercase px-1.5 py-0.2 rounded bg-[#b8864d]/20 text-[#b8864d]">
                {artifact.docxStyleConfig?.theme || modeCfg.defaultTheme}
              </span>
              {normalizedSources.length > 0 && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Globe className="w-2.5 h-2.5" />
                  <span>
                    {t('artifacts.sourcesCountBadge', {
                      count: normalizedSources.length,
                    }) || `${normalizedSources.length} sources`}
                  </span>
                </span>
              )}
            </div>
            <p className="text-black/60 dark:text-stone-400">
              {stats.words} words • ~{stats.estimatedPages}p •{' '}
              {artifact.docxStyleConfig?.pageSize || 'A4'} • v
              {artifact.currentVersion}
            </p>
          </div>
        </div>
        {!isStreaming &&
          (artifact.kind === 'docx' || artifact.kind === 'pdf') && (
            <a
              href={`/api/artifacts/${artifact.id}/download?format=docx`}
              className="px-2.5 py-1 rounded-lg bg-[#b8864d] text-stone-950 text-[11px] font-semibold hover:brightness-110 transition shrink-0 inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>.docx</span>
            </a>
          )}
      </div>

      {isStreaming && !content.trim() ? (
        <div className="py-8 flex flex-col items-center justify-center text-center gap-2 text-xs text-black/60 dark:text-stone-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#b8864d]" />
          <span>
            {t('artifacts.liveWritingBanner') ||
              'Preparing and writing document live...'}
          </span>
        </div>
      ) : (
        <div className="prose prose-sm dark:prose-invert max-w-none break-words text-black dark:text-stone-100 prose-headings:font-semibold prose-h1:text-lg prose-h1:leading-snug prose-h1:mb-2 prose-h2:text-[15px] prose-h2:leading-snug prose-h2:mt-4 prose-h2:mb-1.5 prose-h3:text-sm prose-h3:mt-3 prose-h3:mb-1 prose-p:leading-relaxed prose-table:text-xs prose-pre:max-w-full prose-pre:overflow-x-auto">
          <Markdown options={safeMarkdownOptions}>
            {markdownWithCitations}
          </Markdown>
        </div>
      )}

      {renderSourcesPanel()}
    </div>
  );
};

export default ArtifactPreviewRenderer;
