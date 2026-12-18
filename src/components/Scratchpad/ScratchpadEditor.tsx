import React, {
  useRef,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useDeferredValue,
} from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table as TableIcon,
  Minus,
  Sparkles,
  Eye,
  Edit3,
  Columns,
  Maximize2,
  Minimize2,
  Save,
  Check,
  Layers,
  Info,
  X,
  ChevronLeft,
  ChevronRight,
  ListFilter,
} from 'lucide-react';
import { compiler, MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import CodeBlock from '../MessageRenderer/CodeBlock';
import ErrorBoundary from '../ErrorBoundary';
import { useTranslation } from '@/lib/i18n';
import BatchQueryNavigator from './BatchQueryNavigator';
import {
  parseBatchSections,
  replaceBatchSection,
  BatchSection,
} from '@/lib/scratchpad/batchSections';
import { escapeRawHtmlOutsideCode } from '@/lib/markdown/sanitize';

interface CompiledMarkdownViewProps {
  content: string;
  options: MarkdownToJSX.Options;
  annotate: (
    node: React.ReactNode,
    allowCitations: boolean,
    keyPrefix: string,
  ) => React.ReactNode;
}

const CompiledMarkdownView: React.FC<CompiledMarkdownViewProps> = React.memo(
  ({ content, options, annotate }) => {
    const compiled = useMemo(
      () => compiler(escapeRawHtmlOutsideCode(content), options),
      [content, options],
    );

    return <>{annotate(compiled, true, 'md')}</>;
  },
);

CompiledMarkdownView.displayName = 'CompiledMarkdownView';

interface ScratchpadEditorProps {
  content: string;
  onChange: (newContent: string) => void;
  onSelectText?: (selectedText: string | null) => void;
  onAskAiAboutSelection?: (selectedText: string) => void;
  selectedText?: string | null;
  readOnly?: boolean;
  isGenerating?: boolean;
  hoveredSourceIndex?: number | null;
  onHoverCitation?: (index: number | null) => void;
  templateInfo?: {
    id?: string;
    name?: string;
    icon?: string;
    isBuiltin?: boolean;
  } | null;
  isBatch?: boolean;
  activeQueryIndex?: number;
  onSelectQueryIndex?: (index: number) => void;
  batchViewMode?: 'queries' | 'full';
  onChangeBatchViewMode?: (mode: 'queries' | 'full') => void;
}

const ScratchpadEditor: React.FC<ScratchpadEditorProps> = ({
  content,
  onChange,
  onSelectText,
  onAskAiAboutSelection,
  selectedText,
  readOnly = false,
  isGenerating = false,
  hoveredSourceIndex = null,
  onHoverCitation,
  templateInfo = null,
  isBatch = false,
  activeQueryIndex,
  onSelectQueryIndex,
  batchViewMode,
  onChangeBatchViewMode,
}) => {
  const { t, locale } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'split'>(
    'split',
  );
  const [selectionRange, setSelectionRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [isTemplateBannerDismissed, setIsTemplateBannerDismissed] =
    useState(false);

  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  // Large document section pagination state
  const [sectionPage, setSectionPage] = useState(0);
  const [showAllSections, setShowAllSections] = useState(false);
  const [pageSize, setPageSize] = useState<number>(10);

  // Batch query sections & view scoping
  const parsedSections = useMemo(() => {
    return parseBatchSections(content);
  }, [content]);

  const isBatchDocument = Boolean(isBatch || parsedSections.length >= 2);

  const [internalBatchViewMode, setInternalBatchViewMode] = useState<
    'queries' | 'full'
  >('queries');
  const [internalActiveQueryIndex, setInternalActiveQueryIndex] = useState(0);

  const currentBatchViewMode = batchViewMode ?? internalBatchViewMode;
  const currentActiveQueryIndex = Math.max(
    0,
    Math.min(
      parsedSections.length > 0 ? parsedSections.length - 1 : 0,
      activeQueryIndex ?? internalActiveQueryIndex,
    ),
  );

  const activeSection: BatchSection | undefined =
    parsedSections[currentActiveQueryIndex] || parsedSections[0];
  const isQueriesMode =
    isBatchDocument &&
    currentBatchViewMode === 'queries' &&
    Boolean(activeSection);

  // Displayed content in textarea: active single query note if in queries mode, otherwise full document
  const displayedContent =
    isQueriesMode && activeSection ? activeSection.content : content;

  // Use deferred value for preview so typing in textarea remains fluid at 60fps
  const deferredContent = useDeferredValue(displayedContent);

  const handleContentUpdate = (newText: string) => {
    if (isQueriesMode && activeSection) {
      const updatedFull = replaceBatchSection(
        content,
        currentActiveQueryIndex,
        newText,
      );
      onChange(updatedFull);
    } else {
      onChange(newText);
    }
  };

  // Detect separate query/note sections for bulk batch documents in full mode
  const detectedSections = useMemo(() => {
    if (isQueriesMode || !deferredContent) return null;

    // Strategy 1: Batch export format with divider followed by H1 header (# )
    if (/\n\s*---\s*\n(?=#\s)/.test(deferredContent)) {
      const parts = deferredContent
        .split(/\n\s*---\s*\n(?=#\s)/)
        .filter((p) => p.trim());
      if (parts.length >= 2) return parts;
    }

    // Strategy 2: If document contains multiple top-level Markdown headers (# )
    const h1Matches = deferredContent.match(/(?:^|\n)#\s+[^\n]+/g);
    if (h1Matches && h1Matches.length >= 4) {
      const parts = deferredContent
        .split(/(?:^|\n)(?=#\s+[^\n]+)/)
        .map((p) => p.replace(/^\s*---\s*\n*/, '').trim())
        .filter((p) => p.trim());
      if (parts.length >= 4) return parts;
    }

    // Strategy 3: General horizontal rule divider fallback (---)
    const parts = deferredContent
      .split(/\n\s*---\s*\n/)
      .filter((p) => p.trim());
    return parts.length >= 4 ? parts : null;
  }, [isQueriesMode, deferredContent]);

  const totalPages = detectedSections
    ? Math.max(1, Math.ceil(detectedSections.length / pageSize))
    : 1;

  useEffect(() => {
    if (detectedSections) {
      const maxPage = Math.max(
        0,
        Math.ceil(detectedSections.length / pageSize) - 1,
      );
      if (sectionPage > maxPage) {
        setSectionPage(maxPage);
      }
    }
  }, [detectedSections, pageSize, sectionPage]);

  const handlePageChange = (newPage: number) => {
    const maxPage = detectedSections
      ? Math.max(0, Math.ceil(detectedSections.length / pageSize) - 1)
      : 0;
    const clampedPage = Math.max(0, Math.min(newPage, maxPage));
    setSectionPage(clampedPage);
    if (previewContainerRef.current) {
      previewContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Check if template info is present or if content contains template placeholder structures
  const isTemplateActive = useMemo(() => {
    if (templateInfo) return true;
    if (!content) return false;
    const hasPlaceholders =
      /\[(?:Title|Topic|Article|Heading|Name)[^\]]*\]/i.test(content);
    const hasTemplateSections =
      /(?:##\s*Introduction|##\s*Main Aspects|##\s*Perspectives|##\s*1\.\s*Introduction)/i.test(
        content,
      ) && content.length < 2000;
    return hasPlaceholders || hasTemplateSections;
  }, [templateInfo, content]);

  const showTemplateBanner = isTemplateActive && !isTemplateBannerDismissed;

  const isLocked = Boolean(readOnly || isGenerating);

  // Scroll editor and preview back to top when switching between batch queries
  useEffect(() => {
    if (previewContainerRef.current) {
      previewContainerRef.current.scrollTop = 0;
    }
    if (textareaRef.current) {
      textareaRef.current.scrollTop = 0;
    }
  }, [currentActiveQueryIndex, currentBatchViewMode]);

  // Linear-time helpers for citation badges, source hover highlighting, and selection highlighting
  const renderHighlightedFragment = useCallback(
    (fragment: string, keyPrefix: string): React.ReactNode => {
      if (!fragment) return null;

      const trimmedSelection = selectedText?.trim() || '';
      const shouldHighlightSelection =
        trimmedSelection.length > 1 &&
        !trimmedSelection.includes('\n') &&
        !trimmedSelection.includes('|');

      const renderWithSelection = (
        segment: string,
        segKey: string,
      ): React.ReactNode => {
        if (!shouldHighlightSelection) return segment;
        const lowerSeg = segment.toLowerCase();
        const lowerSel = trimmedSelection.toLowerCase();
        let cursor = 0;
        let matchIdx = lowerSeg.indexOf(lowerSel, cursor);
        if (matchIdx === -1) return segment;

        const parts: React.ReactNode[] = [];
        let partIdx = 0;
        while (matchIdx !== -1) {
          if (matchIdx > cursor) {
            parts.push(segment.slice(cursor, matchIdx));
          }
          const matchedText = segment.slice(
            matchIdx,
            matchIdx + trimmedSelection.length,
          );
          parts.push(
            <span
              key={`${segKey}-sel-${partIdx++}`}
              data-selected="true"
              className="bg-[#b8864d]/25 dark:bg-[#b8864d]/30 text-stone-900 dark:text-stone-100 ring-2 ring-[#b8864d]/60 rounded-md px-1.5 py-0.5 font-medium shadow-sm transition-all inline"
            >
              {matchedText}
            </span>,
          );
          cursor = matchIdx + trimmedSelection.length;
          matchIdx = lowerSeg.indexOf(lowerSel, cursor);
        }
        if (cursor < segment.length) {
          parts.push(segment.slice(cursor));
        }
        return parts;
      };

      const brParts = fragment.split(/(<br\s*\/?>)/gi);
      if (brParts.length === 1) {
        return renderWithSelection(fragment, keyPrefix);
      }

      return brParts.map((part, idx) =>
        /^<br\s*\/?>$/i.test(part) ? (
          <br key={`${keyPrefix}-br-${idx}`} />
        ) : (
          <React.Fragment key={`${keyPrefix}-seg-${idx}`}>
            {renderWithSelection(part, `${keyPrefix}-${idx}`)}
          </React.Fragment>
        ),
      );
    },
    [selectedText],
  );

  const renderTextWithCitations = useCallback(
    (
      text: string,
      keyPrefix: string,
      allowCitations: boolean,
    ): React.ReactNode => {
      if (!text) return text;
      if (!allowCitations) {
        return renderHighlightedFragment(text, keyPrefix);
      }

      // Linear regex with disjoint delimiters to avoid backtracking
      const citationClusterRe = /(?:\s*\[\s*\d+(?:\s*,\s*\d+)*\s*\])+/g;
      const singleBracketRe = /\[\s*(\d+(?:\s*,\s*\d+)*)\s*\]/g;
      const nodes: React.ReactNode[] = [];
      let lastEnd = 0;
      let clusterIdx = 0;
      let match: RegExpExecArray | null;

      while ((match = citationClusterRe.exec(text)) !== null) {
        const rawCluster = match[0];
        singleBracketRe.lastIndex = 0;
        const numbers: number[] = [];
        let bracketMatch: RegExpExecArray | null;

        while ((bracketMatch = singleBracketRe.exec(rawCluster)) !== null) {
          const parsed = bracketMatch[1]
            .split(',')
            .map((n) => parseInt(n.trim(), 10))
            .filter((n) => Number.isFinite(n) && n >= 1);
          numbers.push(...parsed);
        }

        if (numbers.length === 0) {
          continue;
        }

        const prefix = text.slice(lastEnd, match.index);
        let boundaryIdx = 0;
        for (let i = prefix.length - 1; i >= 0; i--) {
          const ch = prefix[i];
          const isSentenceDot =
            ch === '.' && (i + 1 >= prefix.length || /\s/.test(prefix[i + 1]));
          if (
            isSentenceDot ||
            ch === '\n' ||
            ch === '?' ||
            ch === '!' ||
            ch === ';' ||
            ch === ':' ||
            ch === '#' ||
            ch === '>' ||
            ch === '|'
          ) {
            boundaryIdx = i + 1;
            break;
          }
        }

        const beforeSentence = prefix.slice(0, boundaryIdx);
        const sentenceText = prefix.slice(boundaryIdx);

        if (beforeSentence) {
          nodes.push(
            <React.Fragment key={`${keyPrefix}-pre-${clusterIdx}`}>
              {renderHighlightedFragment(
                beforeSentence,
                `${keyPrefix}-pre-${clusterIdx}`,
              )}
            </React.Fragment>,
          );
        }

        const isSentenceHighlighted =
          hoveredSourceIndex !== null &&
          hoveredSourceIndex !== undefined &&
          numbers.includes(hoveredSourceIndex);

        if (sentenceText) {
          nodes.push(
            isSentenceHighlighted ? (
              <span
                key={`${keyPrefix}-sent-${clusterIdx}`}
                className="transition-all duration-200 inline bg-amber-300/60 dark:bg-amber-400/40 text-stone-950 dark:text-stone-50 ring-2 ring-amber-400/90 rounded-md px-1.5 py-0.5 font-semibold shadow-md animate-pulse"
              >
                {renderHighlightedFragment(
                  sentenceText,
                  `${keyPrefix}-sent-${clusterIdx}`,
                )}
              </span>
            ) : (
              <React.Fragment key={`${keyPrefix}-sent-${clusterIdx}`}>
                {renderHighlightedFragment(
                  sentenceText,
                  `${keyPrefix}-sent-${clusterIdx}`,
                )}
              </React.Fragment>
            ),
          );
        }

        numbers.forEach((sourceNum, badgeIdx) => {
          const isBadgeHighlighted = hoveredSourceIndex === sourceNum;
          nodes.push(
            <button
              key={`${keyPrefix}-badge-${clusterIdx}-${badgeIdx}`}
              type="button"
              onMouseEnter={() => onHoverCitation?.(sourceNum)}
              onMouseLeave={() => onHoverCitation?.(null)}
              onClick={() =>
                onAskAiAboutSelection?.(`Regarding source [${sourceNum}]`)
              }
              title={`Source [${sourceNum}]`}
              className={`inline-flex items-center justify-center mx-1 px-1.5 py-0.2 text-[10px] font-bold rounded-md border align-super cursor-pointer transition-all ${
                isBadgeHighlighted
                  ? 'bg-amber-400 text-stone-950 border-amber-500 scale-110 shadow-sm font-extrabold ring-1 ring-amber-500'
                  : 'text-[#b8864d] bg-[#b8864d]/10 hover:bg-[#b8864d]/25 border-[#b8864d]/30'
              }`}
            >
              [{sourceNum}]
            </button>,
          );
        });

        lastEnd = match.index + rawCluster.length;
        clusterIdx++;
      }

      if (nodes.length === 0) {
        return renderHighlightedFragment(text, keyPrefix);
      }

      if (lastEnd < text.length) {
        nodes.push(
          <React.Fragment key={`${keyPrefix}-tail`}>
            {renderHighlightedFragment(
              text.slice(lastEnd),
              `${keyPrefix}-tail`,
            )}
          </React.Fragment>,
        );
      }

      return nodes;
    },
    [
      hoveredSourceIndex,
      onAskAiAboutSelection,
      onHoverCitation,
      renderHighlightedFragment,
    ],
  );

  const markdownOverrides: MarkdownToJSX.Options = useMemo(() => {
    return {
      overrides: {
        table: {
          component: ({ children, ...props }: any) => (
            <div className="w-full my-4 overflow-x-auto rounded-xl border border-light-200 dark:border-[#2a241d] bg-light-secondary/20 dark:bg-[#16120f]/40 shadow-sm">
              <table
                className="w-full min-w-full border-collapse text-left text-xs sm:text-sm"
                {...props}
              >
                {children}
              </table>
            </div>
          ),
        },
        thead: {
          component: ({ children, ...props }: any) => (
            <thead
              className="bg-light-secondary/80 dark:bg-[#1f1a15] text-stone-900 dark:text-stone-100 border-b border-light-200 dark:border-[#2a241d] font-semibold"
              {...props}
            >
              {children}
            </thead>
          ),
        },
        th: {
          component: ({ children, ...props }: any) => (
            <th
              className="px-3.5 py-2.5 font-semibold text-stone-900 dark:text-stone-100 border-r border-light-200/60 dark:border-[#2a241d]/60 last:border-r-0 whitespace-nowrap"
              {...props}
            >
              {children}
            </th>
          ),
        },
        tbody: {
          component: ({ children, ...props }: any) => (
            <tbody
              className="divide-y divide-light-200/60 dark:divide-[#2a241d]/60"
              {...props}
            >
              {children}
            </tbody>
          ),
        },
        tr: {
          component: ({ children, ...props }: any) => (
            <tr
              className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
              {...props}
            >
              {children}
            </tr>
          ),
        },
        td: {
          component: ({ children, ...props }: any) => (
            <td
              className="px-3.5 py-2.5 text-stone-700 dark:text-stone-300 border-r border-light-200/40 dark:border-[#2a241d]/40 last:border-r-0 align-top break-words"
              {...props}
            >
              {children}
            </td>
          ),
        },
      },
      renderRule(next, node, renderChildren, state) {
        // Unwrap unresolved [N][M] reference-link fallbacks back into plain strings so adjacent citations coalesce cleanly
        if (node.type === RuleType.refLink) {
          const rendered = next();
          if (
            React.isValidElement<{ children?: React.ReactNode }>(rendered) &&
            rendered.type === 'span' &&
            typeof rendered.props?.children === 'string'
          ) {
            return rendered.props.children;
          }
          return rendered;
        }
        if (node.type === RuleType.codeInline) {
          return (
            <code
              key={state.key}
              className="bg-black/10 dark:bg-white/10 px-1 py-0.5 rounded text-xs text-[#b8864d]"
            >
              {node.text ?? ''}
            </code>
          );
        }
        if (node.type === RuleType.codeBlock) {
          return (
            <CodeBlock key={state.key} language={node.lang || ''}>
              {node.text ?? ''}
            </CodeBlock>
          );
        }
        return next();
      },
    };
  }, []);

  const annotateElementTree = useCallback(
    (
      node: React.ReactNode,
      allowCitations: boolean,
      keyPrefix: string,
    ): React.ReactNode => {
      if (typeof node === 'string') {
        return renderTextWithCitations(node, keyPrefix, allowCitations);
      }
      if (Array.isArray(node)) {
        return node.map((child, idx) =>
          annotateElementTree(child, allowCitations, `${keyPrefix}-${idx}`),
        );
      }
      if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        if (
          node.type === CodeBlock ||
          node.type === 'code' ||
          node.type === 'pre'
        ) {
          return node;
        }
        const isHeading =
          typeof node.type === 'string' && /^h[1-6]$/.test(node.type);
        if (node.props?.children === undefined) {
          return node;
        }
        return React.cloneElement(
          node,
          undefined,
          annotateElementTree(
            node.props.children,
            allowCitations && !isHeading,
            keyPrefix,
          ),
        );
      }
      return node;
    },
    [renderTextWithCitations],
  );

  const handleTextSelect = () => {
    if (!textareaRef.current) return;
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;

    if (start !== end) {
      const selected = displayedContent.slice(start, end);
      setSelectionRange({ start, end });
      onSelectText?.(selected);
    } else {
      setSelectionRange(null);
      onSelectText?.(null);
    }
  };

  const insertFormat = (
    before: string,
    after: string = '',
    defaultText: string = '',
  ) => {
    if (isLocked || !textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = displayedContent.slice(start, end) || defaultText;

    const newContent =
      displayedContent.slice(0, start) +
      before +
      selected +
      after +
      displayedContent.slice(end);

    handleContentUpdate(newContent);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + selected.length,
      );
    }, 0);
  };

  const insertPrefix = (prefix: string) => {
    if (isLocked || !textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    const lineStart = displayedContent.lastIndexOf('\n', start - 1) + 1;
    const newContent =
      displayedContent.slice(0, lineStart) +
      prefix +
      displayedContent.slice(lineStart);

    handleContentUpdate(newContent);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, end + prefix.length);
    }, 0);
  };

  const wordsCount = displayedContent
    ? displayedContent.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const charsCount = displayedContent ? displayedContent.length : 0;

  const btnClass = `p-1.5 rounded-lg transition ${
    isLocked
      ? 'text-stone-400 dark:text-stone-600 opacity-40 cursor-not-allowed'
      : 'text-stone-600 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer'
  }`;

  return (
    <div className="flex flex-col h-full bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#221c16] rounded-2xl overflow-hidden shadow-sm">
      {/* Batch Research Query Navigator */}
      {isBatchDocument && (
        <BatchQueryNavigator
          sections={parsedSections}
          activeQueryIndex={currentActiveQueryIndex}
          onSelectQueryIndex={(idx) => {
            setInternalActiveQueryIndex(idx);
            onSelectQueryIndex?.(idx);
          }}
          viewMode={currentBatchViewMode}
          onChangeViewMode={(mode) => {
            setInternalBatchViewMode(mode);
            onChangeBatchViewMode?.(mode);
          }}
          isAiGenerating={isGenerating}
        />
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-3 py-2 border-b border-light-200 dark:border-[#221c16] bg-light-secondary/60 dark:bg-[#181411]/60 gap-2">
        {/* Formatting Actions */}
        <div className="flex items-center space-x-1 overflow-x-auto">
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('**', '**', 'bold text')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarBold') || 'Bold (Ctrl+B)'
            }
            className={btnClass}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('*', '*', 'italic text')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarItalic') || 'Italic (Ctrl+I)'
            }
            className={btnClass}
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('~~', '~~', 'strikethrough text')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarStrikethrough') || 'Strikethrough'
            }
            className={btnClass}
          >
            <Strikethrough className="w-4 h-4" />
          </button>

          <div className="w-[1px] h-4 bg-stone-300 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('# ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarHeading1') || 'Heading 1'
            }
            className={btnClass}
          >
            <Heading1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('## ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarHeading2') || 'Heading 2'
            }
            className={btnClass}
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('### ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarHeading3') || 'Heading 3'
            }
            className={btnClass}
          >
            <Heading3 className="w-4 h-4" />
          </button>

          <div className="w-[1px] h-4 bg-stone-300 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('- ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarBulletList') || 'Bulleted list'
            }
            className={btnClass}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('1. ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarNumberedList') || 'Numbered list'
            }
            className={btnClass}
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('- [ ] ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarChecklist') || 'Checklist'
            }
            className={btnClass}
          >
            <CheckSquare className="w-4 h-4" />
          </button>

          <div className="w-[1px] h-4 bg-stone-300 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('`', '`', 'code')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarInlineCode') || 'Inline code'
            }
            className={btnClass}
          >
            <Code className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('```typescript\n', '\n```', 'code()')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarCodeBlock') || 'Code block'
            }
            className={`${btnClass} text-xs font-mono`}
          >
            {'</>'}
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertPrefix('> ')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarQuote') || 'Quote'
            }
            className={btnClass}
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              insertFormat(
                '\n\n| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |\n\n',
              )
            }
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarTable') || 'Table'
            }
            className={btnClass}
          >
            <TableIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => insertFormat('\n\n---\n\n')}
            title={
              isLocked
                ? t('scratchpad.aiEditingLocked') ||
                  'AI is generating... (editing locked)'
                : t('scratchpad.toolbarDivider') || 'Divider'
            }
            className={btnClass}
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {/* AI Generating Indicator in Toolbar & View Mode Controls */}
        <div className="flex items-center space-x-2">
          {isGenerating && (
            <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs animate-pulse">
              <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-500" />
              <span className="font-medium hidden sm:inline">
                {t('scratchpad.aiGeneratingNote') || 'AI is editing note...'}
              </span>
            </div>
          )}

          {/* View Mode Controls */}
          <div className="flex items-center space-x-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`flex items-center space-x-1 px-2 py-1 rounded-lg text-xs font-medium transition ${
                viewMode === 'edit'
                  ? 'bg-light-primary dark:bg-[#1a1613] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('scratchpad.editMode') || 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`flex items-center space-x-1 px-2 py-1 rounded-lg text-xs font-medium transition ${
                viewMode === 'split'
                  ? 'bg-light-primary dark:bg-[#1a1613] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
              }`}
            >
              <Columns className="w-3.5 h-3.5" />
              <span>{t('scratchpad.splitMode') || 'Split'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`flex items-center space-x-1 px-2 py-1 rounded-lg text-xs font-medium transition ${
                viewMode === 'preview'
                  ? 'bg-light-primary dark:bg-[#1a1613] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t('scratchpad.previewMode') || 'Preview'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Template Guide Banner */}
      {showTemplateBanner && (
        <div className="bg-gradient-to-r from-amber-500/10 via-[#b8864d]/10 to-amber-500/5 border-b border-[#b8864d]/25 px-4 py-2.5 flex items-center justify-between text-xs animate-fadeIn transition-all">
          <div className="flex items-center space-x-2.5 text-stone-700 dark:text-stone-300 min-w-0">
            <div className="p-1.5 rounded-lg bg-[#b8864d]/20 text-[#b8864d] shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {templateInfo?.name ||
                    t('scratchpad.templateBannerTitle') ||
                    'Document Template'}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#b8864d]/20 text-[#b8864d] font-bold">
                  {t('scratchpad.templates') || 'Templates'}
                </span>
              </div>
              <p className="text-[11.5px] text-stone-600 dark:text-stone-400 leading-normal mt-0.5">
                {t('scratchpad.templateBannerDesc') ||
                  'The template below defines what the document will look like and what it will consist of. Enter a prompt in the chat, and AI will populate its sections.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsTemplateBannerDismissed(true)}
            className="p-1 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition ml-3 shrink-0"
            title={t('scratchpad.templateBannerDismiss') || 'Dismiss'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Floating Selection AI Quick Action */}
      {selectedText && (
        <div className="bg-[#b8864d]/10 border-b border-[#b8864d]/30 px-4 py-2 flex items-center justify-between animate-fadeIn text-xs">
          <div className="flex items-center space-x-2 text-stone-700 dark:text-stone-300 truncate">
            <Sparkles className="w-3.5 h-3.5 text-[#b8864d] shrink-0" />
            <span className="font-semibold text-[#b8864d]">
              {t('scratchpad.selectedCount') || 'Selected'} (
              {selectedText.length} {t('scratchpad.charsCount') || 'chars'}):
            </span>
            <span className="truncate italic text-stone-500 dark:text-stone-400">
              &quot;{selectedText}&quot;
            </span>
          </div>
          {onAskAiAboutSelection && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onAskAiAboutSelection(selectedText)}
              className={`px-3 py-1 bg-[#b8864d] text-stone-950 rounded-lg text-xs font-medium transition shrink-0 ml-3 ${
                isLocked
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:brightness-110 active:scale-95'
              }`}
            >
              {t('scratchpad.askAiAboutSelection') || 'Ask AI about selection'}
            </button>
          )}
        </div>
      )}

      {/* Editor & Preview Body */}
      <div className="flex-1 relative overflow-hidden flex flex-row">
        {/* Editor Area */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div
            className={`h-full overflow-y-auto ${viewMode === 'split' ? 'w-1/2 border-r border-light-200 dark:border-[#221c16]' : 'w-full'}`}
          >
            <textarea
              ref={textareaRef}
              value={displayedContent}
              readOnly={isLocked}
              disabled={isLocked}
              onSelect={handleTextSelect}
              onKeyUp={handleTextSelect}
              onMouseUp={handleTextSelect}
              onChange={(e) => {
                if (!isLocked) {
                  handleContentUpdate(e.target.value);
                }
              }}
              placeholder={
                isGenerating
                  ? t('scratchpad.aiGeneratingNote') || 'AI is editing note...'
                  : t('scratchpad.editorPlaceholder') ||
                    'Write note content or ask AI to draft it in the chat...'
              }
              className={`w-full h-full p-6 bg-transparent text-sm leading-relaxed text-stone-900 dark:text-stone-100 font-sans resize-none focus:outline-none placeholder:text-stone-400 dark:placeholder:text-stone-600 ${
                isLocked ? 'cursor-not-allowed select-text opacity-90' : ''
              }`}
            />
          </div>
        )}

        {/* Preview Area */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            ref={previewContainerRef}
            className={`h-full overflow-y-auto p-6 ${viewMode === 'split' ? 'w-1/2' : 'w-full'} bg-light-primary dark:bg-[#120f0d] flex flex-col`}
          >
            {displayedContent.trim() ? (
              <div className="flex-1 flex flex-col min-h-0">
                {detectedSections ? (
                  <div className="flex flex-col space-y-4">
                    {/* Bulk Section Navigation Header */}
                    <div className="p-3 rounded-xl border border-[#b8864d]/30 bg-[#b8864d]/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center space-x-2">
                        <Layers className="w-4 h-4 text-[#b8864d]" />
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {t('scratchpad.batchViewTitle') ||
                            'Batch Research View'}
                          :
                        </span>
                        <span className="text-stone-600 dark:text-stone-300">
                          {showAllSections
                            ? `${detectedSections.length} ${t('scratchpad.sectionsCount') && t('scratchpad.sectionsCount') !== 'scratchpad.sectionsCount' ? t('scratchpad.sectionsCount') : 'sections'}`
                            : `${sectionPage * pageSize + 1}–${Math.min(detectedSections.length, (sectionPage + 1) * pageSize)} ${t('common.of') && t('common.of') !== 'common.of' ? t('common.of') : locale === 'pl' ? 'z' : 'of'} ${detectedSections.length}`}
                        </span>
                      </div>

                      <div className="flex items-center space-x-2">
                        {!showAllSections ? (
                          <>
                            <select
                              value={pageSize}
                              onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setSectionPage(0);
                              }}
                              aria-label="Page size"
                              className="px-2 py-1 rounded-lg border border-light-300 dark:border-[#382b20] bg-light-secondary dark:bg-[#1f1914] text-xs text-stone-700 dark:text-stone-200 focus:outline-none"
                            >
                              <option value={10}>10</option>
                              <option value={20}>20</option>
                              <option value={50}>50</option>
                            </select>

                            <button
                              type="button"
                              disabled={sectionPage === 0}
                              onClick={() =>
                                handlePageChange(Math.max(0, sectionPage - 1))
                              }
                              className="px-2 py-1 rounded-lg border border-light-300 dark:border-[#382b20] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 transition flex items-center space-x-1"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              <span>
                                {t('common.previous') &&
                                t('common.previous') !== 'common.previous'
                                  ? t('common.previous')
                                  : locale === 'pl'
                                    ? 'Poprzednia'
                                    : 'Prev'}
                              </span>
                            </button>
                            <span className="text-[11px] font-mono text-stone-400">
                              {sectionPage + 1} / {totalPages}
                            </span>
                            <button
                              type="button"
                              disabled={
                                (sectionPage + 1) * pageSize >=
                                detectedSections.length
                              }
                              onClick={() => handlePageChange(sectionPage + 1)}
                              className="px-2 py-1 rounded-lg border border-light-300 dark:border-[#382b20] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 transition flex items-center space-x-1"
                            >
                              <span>
                                {t('common.next') &&
                                t('common.next') !== 'common.next'
                                  ? t('common.next')
                                  : locale === 'pl'
                                    ? 'Następna'
                                    : 'Next'}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowAllSections(true)}
                              className="px-2.5 py-1 rounded-lg bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 font-medium transition"
                            >
                              {t('scratchpad.showAll') || 'Show All'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowAllSections(false)}
                            className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 text-stone-600 dark:text-stone-300 font-medium transition"
                          >
                            {t('scratchpad.paginateView') || 'Paginated View'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Rendered Sections List */}
                    <div className="space-y-6">
                      {(showAllSections
                        ? detectedSections
                        : detectedSections.slice(
                            sectionPage * pageSize,
                            (sectionPage + 1) * pageSize,
                          )
                      ).map((secText, idx) => {
                        const actualIdx = showAllSections
                          ? idx
                          : sectionPage * pageSize + idx;
                        return (
                          <div
                            key={actualIdx}
                            className="p-4 rounded-xl border border-light-200 dark:border-[#221c16] bg-light-secondary/20 dark:bg-[#15110e]/40 shadow-sm prose prose-stone dark:prose-invert max-w-none text-sm leading-relaxed"
                          >
                            <ErrorBoundary
                              fallback={
                                <div className="whitespace-pre-wrap font-sans text-stone-900 dark:text-stone-100">
                                  {secText}
                                </div>
                              }
                            >
                              <CompiledMarkdownView
                                content={secText}
                                options={markdownOverrides}
                                annotate={annotateElementTree}
                              />
                            </ErrorBoundary>
                          </div>
                        );
                      })}
                    </div>

                    {/* Bottom Section Navigation */}
                    {!showAllSections && totalPages > 1 && (
                      <div className="p-3 mt-4 rounded-xl border border-[#b8864d]/30 bg-[#b8864d]/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-stone-600 dark:text-stone-300">
                          {sectionPage * pageSize + 1}–$
                          {Math.min(
                            detectedSections.length,
                            (sectionPage + 1) * pageSize,
                          )}{' '}
                          {t('common.of') && t('common.of') !== 'common.of'
                            ? t('common.of')
                            : locale === 'pl'
                              ? 'z'
                              : 'of'}{' '}
                          ${detectedSections.length}
                        </span>

                        <div className="flex items-center space-x-2">
                          <button
                            type="button"
                            disabled={sectionPage === 0}
                            onClick={() =>
                              handlePageChange(Math.max(0, sectionPage - 1))
                            }
                            className="px-2 py-1 rounded-lg border border-light-300 dark:border-[#382b20] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 transition flex items-center space-x-1"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>
                              {t('common.previous') &&
                              t('common.previous') !== 'common.previous'
                                ? t('common.previous')
                                : locale === 'pl'
                                  ? 'Poprzednia'
                                  : 'Prev'}
                            </span>
                          </button>
                          <span className="text-[11px] font-mono text-stone-400">
                            {sectionPage + 1} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={
                              (sectionPage + 1) * pageSize >=
                              detectedSections.length
                            }
                            onClick={() => handlePageChange(sectionPage + 1)}
                            className="px-2 py-1 rounded-lg border border-light-300 dark:border-[#382b20] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 transition flex items-center space-x-1"
                          >
                            <span>
                              {t('common.next') &&
                              t('common.next') !== 'common.next'
                                ? t('common.next')
                                : locale === 'pl'
                                  ? 'Następna'
                                  : 'Next'}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="prose prose-stone dark:prose-invert max-w-none text-sm leading-relaxed">
                    <ErrorBoundary
                      fallback={
                        <div className="whitespace-pre-wrap font-sans text-stone-900 dark:text-stone-100">
                          {deferredContent}
                        </div>
                      }
                    >
                      <CompiledMarkdownView
                        content={deferredContent}
                        options={markdownOverrides}
                        annotate={annotateElementTree}
                      />
                    </ErrorBoundary>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-stone-400 dark:text-stone-600 italic">
                {t('scratchpad.previewEmpty') ||
                  '(Preview will appear here once content is entered)'}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-light-200 dark:border-[#221c16] bg-light-secondary/40 dark:bg-[#16120f]/40 text-[11px] text-stone-400 dark:text-stone-500">
        <div className="flex items-center space-x-3">
          {isQueriesMode && activeSection && (
            <>
              <span className="font-semibold text-[#b8864d]">
                #{activeSection.number} ({currentActiveQueryIndex + 1}/
                {parsedSections.length})
              </span>
              <span>•</span>
            </>
          )}
          <span>
            {wordsCount} {t('scratchpad.wordsCount') || 'words'}
          </span>
          <span>•</span>
          <span>
            {charsCount} {t('scratchpad.charsCount') || 'chars'}
          </span>
        </div>
        <div className="flex items-center space-x-2">
          {isGenerating ? (
            <span className="flex items-center space-x-1.5 text-amber-500 animate-pulse font-medium">
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              <span>
                {t('scratchpad.aiGeneratingNote') || 'AI is editing note...'}
              </span>
            </span>
          ) : (
            <span className="flex items-center space-x-1 text-emerald-500">
              <Check className="w-3 h-3" />
              <span>{t('scratchpad.saved') || 'Saved'}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default ScratchpadEditor;
