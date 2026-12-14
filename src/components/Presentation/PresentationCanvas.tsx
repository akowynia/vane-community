'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  FileText,
  Columns,
  MessageSquare,
  Sparkles,
  Download,
  Quote,
  Presentation as PresentationIcon,
  Palette,
  Wand2,
  Minimize,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  BarChart2,
  Workflow,
  Table2,
  Gauge,
  Loader2,
} from 'lucide-react';
import Markdown, { MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import SlideChartRenderer from './SlideChartRenderer';
import SlideVisualRenderer from './SlideVisualRenderer';
import CodeBlock from '../MessageRenderer/CodeBlock';
import MermaidBlock from '../MessageRenderer/MermaidBlock';
import { exportPresentationToPptx } from '@/lib/presentation/exportPptx';
import {
  parseSlidesFromMarkdown,
  remapCitationsToLocalIndices,
  sanitizeExternalUrl,
  deleteSlideInMarkdown,
  moveSlideInMarkdown,
  insertSlideAfterInMarkdown,
} from '@/lib/presentation/slideParser';
import type {
  ParsedSlide,
  PresentationProgressEvent,
} from '@/lib/presentation/types';

export type { ParsedSlide };

interface PresentationCanvasProps {
  content: string;
  title: string;
  theme?: string;
  sources?: any[];
  readOnly?: boolean;
  isGenerating?: boolean;
  generationProgress?: PresentationProgressEvent | null;
  onChangeContent?: (newContent: string) => void;
  onChangeTheme?: (newTheme: string) => void;
  onSlideAction?: (
    slideIndex: number,
    action: 'regenerate_slide' | 'condense_slide',
  ) => void;
  onHoverCitation?: (sourceIndex: number | null) => void;
  onClickCitation?: (sourceIndex: number) => void;
  hoveredSourceIndex?: number | null;
}

const THEME_STYLES: Record<
  string,
  {
    labelKey: string;
    defaultLabel: string;
    isLight: boolean;
    bgClass: string;
    cardClass: string;
    textClass: string;
    subtitleClass: string;
    mutedClass: string;
    accentColor: string;
    headingClass: string;
    borderClass: string;
    pillBgClass: string;
  }
> = {
  'dark-modern': {
    labelKey: 'themeDark',
    defaultLabel: 'Dark Modern',
    isLight: false,
    bgClass: 'bg-[#0b0f17] text-slate-100',
    cardClass: 'bg-slate-900/60 border-slate-800',
    textClass: 'text-slate-200',
    subtitleClass: 'text-slate-300',
    mutedClass: 'text-slate-400',
    accentColor: '#38bdf8',
    headingClass: 'text-white',
    borderClass: 'border-white/10',
    pillBgClass: 'bg-white/10 text-slate-200',
  },
  'minimal-light': {
    labelKey: 'themeLight',
    defaultLabel: 'Minimal Light',
    isLight: true,
    bgClass: 'bg-[#f8fafc] text-slate-900',
    cardClass: 'bg-white border-slate-200',
    textClass: 'text-slate-700',
    subtitleClass: 'text-slate-600',
    mutedClass: 'text-slate-500',
    accentColor: '#2563eb',
    headingClass: 'text-slate-950',
    borderClass: 'border-slate-200',
    pillBgClass: 'bg-slate-100 text-slate-700',
  },
  'cyber-tech': {
    labelKey: 'themeCyber',
    defaultLabel: 'Cyber Tech',
    isLight: false,
    bgClass: 'bg-[#050811] text-cyan-50',
    cardClass: 'bg-[#0b1329]/75 border-cyan-900/50',
    textClass: 'text-cyan-100/85',
    subtitleClass: 'text-cyan-200/85',
    mutedClass: 'text-cyan-300/65',
    accentColor: '#06b6d4',
    headingClass: 'text-cyan-300',
    borderClass: 'border-cyan-500/20',
    pillBgClass: 'bg-cyan-500/15 text-cyan-200',
  },
  'business-emerald': {
    labelKey: 'themeEmerald',
    defaultLabel: 'Business Emerald',
    isLight: false,
    bgClass: 'bg-[#03221a] text-emerald-50',
    cardClass: 'bg-[#063b2f]/75 border-emerald-800/50',
    textClass: 'text-emerald-100/90',
    subtitleClass: 'text-emerald-200/85',
    mutedClass: 'text-emerald-300/70',
    accentColor: '#34d399',
    headingClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/20',
    pillBgClass: 'bg-emerald-500/15 text-emerald-200',
  },
  'warm-gold': {
    labelKey: 'themeGold',
    defaultLabel: 'Warm Gold',
    isLight: false,
    bgClass: 'bg-[#14120e] text-amber-50',
    cardClass: 'bg-[#211c15]/80 border-amber-900/40',
    textClass: 'text-amber-100/85',
    subtitleClass: 'text-stone-300',
    mutedClass: 'text-stone-400',
    accentColor: '#f59e0b',
    headingClass: 'text-amber-400',
    borderClass: 'border-amber-500/20',
    pillBgClass: 'bg-amber-500/15 text-amber-200',
  },
};

const EMPTY_ELEMENT = () => null;

export const PresentationCanvas: React.FC<PresentationCanvasProps> = ({
  content,
  title,
  theme = 'dark-modern',
  sources = [],
  readOnly = false,
  isGenerating = false,
  generationProgress = null,
  onChangeContent,
  onChangeTheme,
  onSlideAction,
  onHoverCitation,
  onClickCitation,
  hoveredSourceIndex = null,
}) => {
  const { t, locale } = useTranslation();
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'slides' | 'markdown' | 'split'>(
    'slides',
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSpeakerNotes, setShowSpeakerNotes] = useState(false);
  const [showFilmstrip] = useState(true);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeThemeStyle = THEME_STYLES[theme] || THEME_STYLES['dark-modern'];
  const isLight = activeThemeStyle.isLight;

  const { remappedContent, citedSources } = useMemo(() => {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      return { remappedContent: '', citedSources: [] as any[] };
    }
    const { content: remapped, citedSources: cited } =
      remapCitationsToLocalIndices(trimmed, sources);
    return { remappedContent: remapped, citedSources: cited };
  }, [content, sources]);

  const slides: ParsedSlide[] = useMemo(() => {
    if (!remappedContent) {
      const placeholderTitle =
        title || t('presentation.newPresentation') || 'New Presentation';
      const placeholderBody =
        t('presentation.generatingPlaceholder') ||
        'The presentation is being generated or is waiting for the plan to be approved...';
      return [
        {
          id: 1,
          rawContent: `# ${placeholderTitle}\n\n${placeholderBody}`,
          title: placeholderTitle,
          layout: 'hero',
          bodyMarkdown: placeholderBody,
          charts: [],
          visuals: [],
          mermaidDiagrams: [],
          speakerNotes: '',
          citations: [],
        },
      ];
    }

    return parseSlidesFromMarkdown(remappedContent, {
      fallbackTitle:
        title || t('presentation.newPresentation') || 'Presentation',
      slideLabelTemplate:
        t('presentation.slideNumberLabel') || 'Slide {number}',
      fallbackTopicTemplate:
        t('presentation.topicNumberFallback') || 'Topic {number}',
      fallbackIntroTitle:
        t('presentation.introductionFallback') || 'Introduction',
      fallbackMetricTitle:
        t('presentation.visualMetricsFallback') || 'Key Metrics',
      fallbackCardsTitle:
        t('presentation.cardsFallbackTitle') || 'Key Concepts',
      fallbackProcessTitle:
        t('presentation.visualProcessFallback') || 'Process Flow',
      fallbackComparisonTitle:
        t('presentation.visualComparisonFallback') || 'Comparison',
    });
  }, [remappedContent, title, t]);

  const currentSlide = slides[activeSlideIndex] || slides[0];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewMode !== 'slides' && !isFullscreen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setActiveSlideIndex((prev) => Math.min(prev + 1, slides.length - 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setActiveSlideIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'f' || e.key === 'F11') {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [slides.length, viewMode, isFullscreen]);

  useEffect(() => {
    if (activeSlideIndex >= slides.length) {
      setActiveSlideIndex(Math.max(0, slides.length - 1));
    }
  }, [slides.length, activeSlideIndex]);

  const handleExportMarkdown = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title || 'presentation'}.md`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(
      t('presentation.markdownExportSuccess') ||
        'Downloaded the presentation as Markdown',
    );
  };

  const handleExportPptx = async () => {
    setIsExportingPptx(true);
    try {
      await exportPresentationToPptx({
        title,
        slides,
        theme,
        locale,
        sources: citedSources,
        includeSpeakerNotes: true,
        includeSources: true,
        labels: {
          coverBadge:
            t('presentation.pptxCoverBadge') || 'PRESENTATION • VANE AI',
          slidesLabel: t('presentation.slideCountSuffix') || 'slides',
          slidePrefix: t('presentation.pptxSlidePrefix') || 'SLIDE',
          sourcesPrefix: t('presentation.pptxSourcesPrefix') || 'Sources:',
          diagramTitle:
            t('presentation.pptxDiagramTitle') || 'ARCHITECTURE & FLOW',
          bibliographyTitle:
            t('presentation.pptxBibliographyTitle') ||
            'BIBLIOGRAPHY AND RESEARCH SOURCES',
          bibliographyNotes:
            t('presentation.pptxBibliographyNotes') ||
            'Overview of sources collected during web research.',
        },
      });
      toast.success(
        t('presentation.pptxExportSuccess') ||
          'Successfully exported PowerPoint presentation (.pptx)',
      );
    } catch (err: any) {
      console.error('PPTX export error:', err);
      const errMsg = err?.message || err?.toString() || '';
      toast.error(
        errMsg
          ? (
              t('presentation.pptxExportErrorWithMessage') ||
              'Error generating the PPTX file: {message}'
            ).replace('{message}', errMsg)
          : t('presentation.pptxExportError') ||
              'Error generating the PPTX file.',
      );
    } finally {
      setIsExportingPptx(false);
    }
  };

  const handleAddSlide = () => {
    if (!onChangeContent) return;
    const newSlideTitle = (
      t('presentation.topicNumberFallback') || 'Topic {number}'
    ).replace('{number}', String(slides.length + 1));
    const template = `<!-- layout: content -->\n# ${newSlideTitle}\n## Key takeaway\n\n- **Core point:** Add concrete insight or evidence here.\n- **Impact:** Explain why this matters for the audience.\n\n<!-- speaker: Expand on this slide with supporting context and transition to the next topic. -->`;
    const nextContent = insertSlideAfterInMarkdown(
      content,
      activeSlideIndex,
      template,
    );
    onChangeContent(nextContent);
    setActiveSlideIndex((prev) => Math.min(prev + 1, slides.length));
    toast.success(t('presentation.slideAddedToast') || 'Added a new slide');
  };

  const handleDeleteSlide = () => {
    if (!onChangeContent || slides.length <= 1) return;
    const nextContent = deleteSlideInMarkdown(content, activeSlideIndex);
    onChangeContent(nextContent);
    setActiveSlideIndex((prev) => Math.max(0, prev - 1));
    toast.success(t('presentation.slideDeletedToast') || 'Slide removed');
  };

  const handleMoveSlide = (direction: 'left' | 'right') => {
    if (!onChangeContent) return;
    const targetIdx =
      direction === 'left' ? activeSlideIndex - 1 : activeSlideIndex + 1;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const nextContent = moveSlideInMarkdown(
      content,
      activeSlideIndex,
      direction,
    );
    onChangeContent(nextContent);
    setActiveSlideIndex(targetIdx);
  };

  const slideMarkdownOptions: MarkdownToJSX.Options = useMemo(
    () => ({
      renderRule(next, node, _renderChildren, state) {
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
        h1: EMPTY_ELEMENT,
        h2: EMPTY_ELEMENT,
        script: EMPTY_ELEMENT,
        iframe: EMPTY_ELEMENT,
        object: EMPTY_ELEMENT,
        embed: EMPTY_ELEMENT,
        form: EMPTY_ELEMENT,
        style: EMPTY_ELEMENT,
        link: EMPTY_ELEMENT,
        meta: EMPTY_ELEMENT,
        a: {
          component: ({ href, children, ...props }: any) => {
            const safeHref = sanitizeExternalUrl(href);
            if (!safeHref) {
              return (
                <span className="underline decoration-dotted">{children}</span>
              );
            }
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:opacity-80"
                style={{ color: activeThemeStyle.accentColor }}
                {...props}
              >
                {children}
              </a>
            );
          },
        },
        ul: {
          props: {
            className: 'space-y-2 my-1.5 list-disc pl-5',
          },
        },
        ol: {
          props: {
            className: 'space-y-2 my-1.5 list-decimal pl-5',
          },
        },
        li: {
          props: {
            className: 'leading-relaxed',
          },
        },
        p: {
          props: {
            className: 'my-1.5 leading-relaxed',
          },
        },
        strong: {
          props: {
            className: isLight
              ? 'font-bold text-slate-950'
              : 'font-bold text-white',
          },
        },
        table: {
          component: ({ children, ...props }: any) => (
            <div
              className={`w-full my-2 overflow-x-auto rounded-xl border ${
                isLight
                  ? 'border-slate-200 bg-white shadow-sm'
                  : 'border-white/10 bg-black/25'
              }`}
            >
              <table
                className="w-full border-collapse text-left text-xs sm:text-sm"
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
              className={
                isLight
                  ? 'bg-slate-100 text-slate-900 border-b border-slate-200'
                  : 'bg-white/10 text-white border-b border-white/10'
              }
              {...props}
            >
              {children}
            </thead>
          ),
        },
        th: {
          component: ({ children, ...props }: any) => (
            <th
              className={`px-3 py-2 font-bold border-r last:border-r-0 ${
                isLight ? 'border-slate-200' : 'border-white/10'
              }`}
              {...props}
            >
              {children}
            </th>
          ),
        },
        tbody: {
          component: ({ children, ...props }: any) => (
            <tbody
              className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-white/10'}`}
              {...props}
            >
              {children}
            </tbody>
          ),
        },
        td: {
          component: ({ children, ...props }: any) => (
            <td
              className={`px-3 py-2 border-r last:border-r-0 align-top ${
                isLight
                  ? 'border-slate-200/70 text-slate-700'
                  : 'border-white/10 text-stone-200'
              }`}
              {...props}
            >
              {children}
            </td>
          ),
        },
      },
    }),
    [activeThemeStyle.accentColor, isLight],
  );

  const renderMarkdownBlock = (md: string) => {
    if (!md) return null;
    return (
      <div
        className={`prose max-w-none text-xs sm:text-sm md:text-base leading-relaxed ${
          isLight ? 'prose-slate' : 'prose-invert'
        } ${activeThemeStyle.textClass}`}
      >
        <Markdown options={slideMarkdownOptions}>{md}</Markdown>
      </div>
    );
  };

  const renderMermaidDiagrams = (diagrams: string[]) => {
    if (!diagrams || diagrams.length === 0) return null;
    return (
      <div className="space-y-2">
        {diagrams.map((diagram, idx) => (
          <div
            key={idx}
            className={`rounded-2xl border p-2 overflow-hidden ${
              isLight
                ? 'bg-white border-slate-200 shadow-sm'
                : 'bg-black/30 border-white/10'
            }`}
          >
            <MermaidBlock chart={diagram} />
          </div>
        ))}
      </div>
    );
  };

  const renderChartsAndVisuals = (slide: ParsedSlide) => (
    <div className="space-y-2.5">
      {slide.charts.map((chart, cIdx) => (
        <SlideChartRenderer
          key={`chart-${cIdx}`}
          chartData={chart}
          sources={citedSources}
          onHoverSource={onHoverCitation}
          onClickSource={onClickCitation}
          accentColor={activeThemeStyle.accentColor}
          isLightTheme={isLight}
        />
      ))}
      {slide.visuals.map((visual, vIdx) => (
        <SlideVisualRenderer
          key={`visual-${vIdx}`}
          data={visual}
          accentColor={activeThemeStyle.accentColor}
          isLightTheme={isLight}
          onHoverSource={onHoverCitation}
          onClickSource={onClickCitation}
        />
      ))}
      {renderMermaidDiagrams(slide.mermaidDiagrams)}
    </div>
  );

  const renderSlideBodyByLayout = (slide: ParsedSlide) => {
    const hasVisualLayer =
      slide.charts.length > 0 ||
      slide.visuals.length > 0 ||
      slide.mermaidDiagrams.length > 0;
    const hasProse = Boolean(slide.bodyMarkdown?.trim());

    if (slide.layout === 'hero') {
      return (
        <div className="flex-1 flex flex-col justify-center items-start py-4">
          <div
            className="w-16 h-1.5 rounded-full mb-5"
            style={{ backgroundColor: activeThemeStyle.accentColor }}
          />
          <h2
            className={`text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight mb-3 ${activeThemeStyle.headingClass}`}
          >
            {slide.title}
          </h2>
          {slide.subtitle && (
            <p
              className={`text-sm sm:text-lg lg:text-xl font-medium max-w-3xl mb-5 ${activeThemeStyle.subtitleClass}`}
            >
              {slide.subtitle}
            </p>
          )}
          {hasProse && (
            <div className="max-w-3xl w-full mt-1">
              {renderMarkdownBlock(slide.bodyMarkdown)}
            </div>
          )}
          {hasVisualLayer && (
            <div className="w-full mt-4">{renderChartsAndVisuals(slide)}</div>
          )}
        </div>
      );
    }

    if (slide.layout === 'split' && hasVisualLayer && hasProse) {
      return (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center h-full">
          <div className="md:col-span-5 flex flex-col justify-center">
            {renderMarkdownBlock(slide.bodyMarkdown)}
          </div>
          <div className="md:col-span-7">{renderChartsAndVisuals(slide)}</div>
        </div>
      );
    }

    if (slide.layout === 'closing') {
      return (
        <div className="flex flex-col justify-center h-full space-y-4">
          {hasVisualLayer && renderChartsAndVisuals(slide)}
          {hasProse && (
            <div
              className={`p-5 rounded-2xl border ${
                isLight
                  ? 'bg-white border-slate-200 shadow-sm'
                  : 'bg-white/[0.04] border-white/10'
              }`}
              style={{
                borderLeftWidth: '4px',
                borderLeftColor: activeThemeStyle.accentColor,
              }}
            >
              {renderMarkdownBlock(slide.bodyMarkdown)}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {hasVisualLayer && renderChartsAndVisuals(slide)}
        {hasProse && renderMarkdownBlock(slide.bodyMarkdown)}
      </div>
    );
  };

  const progressLabel = useMemo(() => {
    if (!generationProgress) return null;
    switch (generationProgress.phase) {
      case 'clarifying':
        return (
          t('presentation.clarificationRoundHeader', {
            round: generationProgress.current || 1,
            max: generationProgress.total || 2,
          }) || 'Clarifying requirements...'
        );
      case 'planning':
        return (
          t('presentation.generatingPlan') || 'Building presentation outline...'
        );
      case 'researching':
        return (
          t('presentation.progressResearching') ||
          'Researching web sources ({current}/{total})...'
        )
          .replace('{current}', String(generationProgress.current || 1))
          .replace('{total}', String(generationProgress.total || 1));
      case 'synthesizing_facts':
        return (
          t('presentation.progressSynthesizingFacts') ||
          'Extracting verified facts & numbers...'
        );
      case 'generating_slides':
        return (
          t('presentation.progressGeneratingSlides') ||
          'Generating slides ({current}/{total})...'
        )
          .replace('{current}', String(generationProgress.current || 1))
          .replace(
            '{total}',
            String(generationProgress.total || slides.length),
          );
      case 'validating':
        return (
          t('presentation.progressValidating') ||
          'Validating slide count and structure...'
        );
      case 'editing_slide':
        return (
          t('presentation.progressEditingSlide') ||
          'Updating slide {current} of {total}...'
        )
          .replace('{current}', String(generationProgress.current || 1))
          .replace(
            '{total}',
            String(generationProgress.total || slides.length),
          );
      default:
        return t('presentation.generatingSlides') || 'Generating slides...';
    }
  }, [generationProgress, slides.length, t]);

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col h-full w-full select-none ${
        isFullscreen ? 'fixed inset-0 z-50 bg-black p-4 sm:p-8' : ''
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-light-secondary/60 dark:bg-[#16120e]/80 backdrop-blur-md border-b border-light-200 dark:border-[#221c16] flex-shrink-0 z-10">
        {/* Left: View Mode Switches */}
        <div className="flex items-center space-x-1 p-0.5 rounded-xl bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
          <button
            type="button"
            onClick={() => setViewMode('slides')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'slides'
                ? 'bg-amber-500 text-stone-950 shadow-sm'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <PresentationIcon className="w-3.5 h-3.5" />
            <span>{t('presentation.slidesView') || 'Slides'}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'split'
                ? 'bg-amber-500 text-stone-950 shadow-sm'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
            <span>{t('presentation.splitView') || 'Split'}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('markdown')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'markdown'
                ? 'bg-amber-500 text-stone-950 shadow-sm'
                : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {t('presentation.markdownView') || 'Code / Markdown'}
            </span>
          </button>
        </div>

        {/* Center: Slide Index / Navigation */}
        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            disabled={activeSlideIndex === 0}
            onClick={() => setActiveSlideIndex((prev) => Math.max(prev - 1, 0))}
            className="p-1.5 rounded-lg text-stone-400 hover:text-amber-500 hover:bg-black/5 dark:hover:bg-white/5 transition disabled:opacity-30"
            title={t('presentation.previousSlide') || 'Previous slide'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="text-xs font-mono font-bold text-stone-700 dark:text-stone-300">
            {activeSlideIndex + 1} / {slides.length}
          </span>

          <button
            type="button"
            disabled={activeSlideIndex === slides.length - 1}
            onClick={() =>
              setActiveSlideIndex((prev) =>
                Math.min(prev + 1, slides.length - 1),
              )
            }
            className="p-1.5 rounded-lg text-stone-400 hover:text-amber-500 hover:bg-black/5 dark:hover:bg-white/5 transition disabled:opacity-30"
            title={t('presentation.nextSlide') || 'Next slide'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center space-x-1.5">
          {/* Live Theme Selector */}
          {onChangeTheme && (
            <div
              className="flex items-center space-x-1 px-2 py-1 rounded-xl border border-light-200 dark:border-[#2a241d] bg-black/5 dark:bg-white/5"
              title={t('presentation.changeTheme') || 'Visual theme'}
            >
              <Palette className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <select
                value={theme}
                disabled={isGenerating}
                onChange={(e) => onChangeTheme(e.target.value)}
                className="bg-transparent text-xs font-medium text-stone-700 dark:text-stone-200 focus:outline-none cursor-pointer"
              >
                {Object.entries(THEME_STYLES).map(([id, cfg]) => (
                  <option
                    key={id}
                    value={id}
                    className="bg-stone-900 text-stone-100"
                  >
                    {t(`presentation.${cfg.labelKey}`) || cfg.defaultLabel}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Speaker Notes Toggle */}
          <button
            type="button"
            onClick={() => setShowSpeakerNotes(!showSpeakerNotes)}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${
              showSpeakerNotes
                ? 'border-amber-500 bg-amber-500/10 text-amber-500'
                : 'border-transparent text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            title={t('presentation.speakerNotes') || 'Speaker Notes'}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {t('presentation.speakerNotes') || 'Notes'}
            </span>
          </button>

          {/* Export PPTX */}
          <button
            type="button"
            disabled={isExportingPptx}
            onClick={handleExportPptx}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 text-xs font-semibold transition disabled:opacity-50"
            title={
              t('presentation.exportPptx') ||
              'Download PowerPoint presentation (.pptx)'
            }
          >
            <PresentationIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isExportingPptx
                ? t('presentation.exporting') || 'Exporting...'
                : 'PPTX'}
            </span>
          </button>

          {/* Export Markdown */}
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="p-2 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-black/5 dark:hover:bg-white/5 transition"
            title={
              t('presentation.exportSlidesMarkdown') || 'Export as Markdown'
            }
          >
            <Download className="w-4 h-4" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-2 rounded-xl text-stone-400 hover:text-amber-500 hover:bg-black/5 dark:hover:bg-white/5 transition"
            title={
              isFullscreen
                ? t('presentation.exitFullscreen') || 'Exit Fullscreen'
                : t('presentation.fullscreen') || 'Fullscreen (F11)'
            }
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Live Generation Progress Banner */}
      {isGenerating && progressLabel && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-3 text-xs text-amber-600 dark:text-amber-300 shrink-0">
          <div className="flex items-center space-x-2 min-w-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="font-semibold truncate">{progressLabel}</span>
            {generationProgress?.detail && (
              <span className="text-[11px] opacity-80 truncate hidden md:inline">
                — {generationProgress.detail}
              </span>
            )}
          </div>
          {generationProgress?.total && generationProgress.total > 0 && (
            <div className="w-28 h-1.5 rounded-full bg-amber-500/20 overflow-hidden shrink-0">
              <div
                className="h-full bg-amber-500 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((generationProgress.current || 0) /
                        generationProgress.total) *
                        100,
                    ),
                  )}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Main Workspace View Container */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* SLIDE DECK RENDERER (16:9 Slide Canvas) */}
        {(viewMode === 'slides' || viewMode === 'split') && (
          <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto bg-stone-950/20 dark:bg-stone-950/40 min-w-0">
            {/* Quick Slide Actions Bar */}
            {!readOnly && !isGenerating && remappedContent && !isFullscreen && (
              <div className="w-full max-w-5xl mb-2 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center space-x-1.5">
                  {onSlideAction && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onSlideAction(activeSlideIndex, 'regenerate_slide')
                        }
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 font-semibold transition"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>
                          {t('presentation.regenerateSlide') || 'Improve slide'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSlideAction(activeSlideIndex, 'condense_slide')
                        }
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/5 border border-light-200 dark:border-[#2a241d] text-stone-600 dark:text-stone-300 hover:border-amber-500/40 font-medium transition"
                      >
                        <Minimize className="w-3 h-3" />
                        <span>
                          {t('presentation.condenseSlide') || 'Condense'}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {onChangeContent && (
                  <div className="flex items-center space-x-1">
                    <button
                      type="button"
                      onClick={handleAddSlide}
                      className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-black/5 dark:bg-white/5 border border-light-200 dark:border-[#2a241d] text-stone-600 dark:text-stone-300 hover:border-amber-500/40 transition"
                      title={t('presentation.addSlide') || 'Add Slide'}
                    >
                      <Plus className="w-3 h-3" />
                      <span className="hidden sm:inline">
                        {t('presentation.addSlide') || 'Add Slide'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={activeSlideIndex === 0}
                      onClick={() => handleMoveSlide('left')}
                      className="p-1 rounded-lg bg-black/5 dark:bg-white/5 border border-light-200 dark:border-[#2a241d] text-stone-600 dark:text-stone-300 hover:border-amber-500/40 transition disabled:opacity-30"
                      title={
                        t('presentation.moveSlideLeft') || 'Move slide left'
                      }
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={activeSlideIndex >= slides.length - 1}
                      onClick={() => handleMoveSlide('right')}
                      className="p-1 rounded-lg bg-black/5 dark:bg-white/5 border border-light-200 dark:border-[#2a241d] text-stone-600 dark:text-stone-300 hover:border-amber-500/40 transition disabled:opacity-30"
                      title={
                        t('presentation.moveSlideRight') || 'Move slide right'
                      }
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={slides.length <= 1}
                      onClick={handleDeleteSlide}
                      className="p-1 rounded-lg bg-black/5 dark:bg-white/5 border border-light-200 dark:border-[#2a241d] text-stone-500 hover:text-red-500 hover:border-red-500/40 transition disabled:opacity-30"
                      title={t('presentation.deleteSlide') || 'Delete Slide'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 16:9 Aspect Ratio Slide Container */}
            <div
              className={`w-full max-w-5xl aspect-[16/9] rounded-2xl sm:rounded-3xl p-6 sm:p-9 shadow-2xl border flex flex-col justify-between relative overflow-hidden transition-all duration-300 ${activeThemeStyle.bgClass} ${activeThemeStyle.cardClass}`}
              style={{
                boxShadow: `0 20px 50px -10px ${activeThemeStyle.accentColor}18`,
              }}
            >
              {/* Slide Background Subtle Radial Glow */}
              <div
                className="absolute -right-20 -top-20 w-80 h-80 rounded-full opacity-15 pointer-events-none blur-3xl"
                style={{ backgroundColor: activeThemeStyle.accentColor }}
              />

              {/* Slide Header (hidden on hero layout which renders its own hero header) */}
              {currentSlide.layout !== 'hero' ? (
                <div className="relative z-10 shrink-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`text-[10px] font-mono font-bold tracking-widest uppercase px-2.5 py-0.5 rounded-full border ${activeThemeStyle.borderClass}`}
                        style={{ color: activeThemeStyle.accentColor }}
                      >
                        {(
                          t('presentation.slideNumberLabel') || 'Slide {number}'
                        ).replace('{number}', String(activeSlideIndex + 1))}
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full ${activeThemeStyle.pillBgClass}`}
                      >
                        {currentSlide.layout}
                      </span>
                    </div>

                    {currentSlide.citations.length > 0 && (
                      <div className="flex items-center flex-wrap gap-1">
                        {currentSlide.citations.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${
                              hoveredSourceIndex === c
                                ? 'bg-amber-500 text-stone-950 font-bold'
                                : activeThemeStyle.pillBgClass
                            }`}
                            onMouseEnter={() =>
                              onHoverCitation && onHoverCitation(c)
                            }
                            onMouseLeave={() =>
                              onHoverCitation && onHoverCitation(null)
                            }
                            onClick={() =>
                              onClickCitation && onClickCitation(c)
                            }
                          >
                            [{c}]
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <h2
                    className={`text-lg sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-snug line-clamp-2 ${activeThemeStyle.headingClass}`}
                  >
                    {currentSlide.title}
                  </h2>

                  {currentSlide.subtitle && (
                    <h3
                      className={`text-xs sm:text-sm font-medium mt-1 line-clamp-2 ${activeThemeStyle.subtitleClass}`}
                    >
                      {currentSlide.subtitle}
                    </h3>
                  )}
                </div>
              ) : (
                <div className="relative z-10 shrink-0 flex items-center justify-between">
                  <span
                    className={`text-[10px] font-mono font-bold tracking-widest uppercase px-2.5 py-0.5 rounded-full border ${activeThemeStyle.borderClass}`}
                    style={{ color: activeThemeStyle.accentColor }}
                  >
                    {(
                      t('presentation.slideNumberLabel') || 'Slide {number}'
                    ).replace('{number}', String(activeSlideIndex + 1))}
                  </span>
                </div>
              )}

              {/* Slide Body Content & Interactive Visuals */}
              <div className="relative z-10 flex-1 my-2 sm:my-3 overflow-y-auto pr-1 select-text flex flex-col justify-center">
                {renderSlideBodyByLayout(currentSlide)}
              </div>

              {/* Slide Footer */}
              <div
                className={`relative z-10 pt-3 border-t ${activeThemeStyle.borderClass} flex items-center justify-between text-xs ${activeThemeStyle.mutedClass}`}
              >
                <span className="font-semibold truncate max-w-xs">{title}</span>
                <span className="font-mono text-[11px] opacity-80">
                  {activeSlideIndex + 1} / {slides.length}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* RAW MARKDOWN EDITOR VIEW */}
        {(viewMode === 'markdown' || viewMode === 'split') && (
          <div className="flex-1 flex flex-col bg-light-primary dark:bg-[#120f0d] border-l border-light-200 dark:border-[#221c16] min-w-0">
            <div className="p-2 border-b border-light-200 dark:border-[#221c16] flex items-center justify-between text-xs text-stone-500">
              <span className="font-semibold">
                {t('presentation.markdownEditorHint') ||
                  'Markdown (slides separated by `---`)'}
              </span>
              {isGenerating && (
                <span className="text-amber-500 font-semibold animate-pulse flex items-center space-x-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {t('presentation.aiUpdatingSlides') ||
                      'AI is updating the slides...'}
                  </span>
                </span>
              )}
            </div>
            <textarea
              readOnly={readOnly || isGenerating}
              value={content}
              onChange={(e) =>
                onChangeContent && onChangeContent(e.target.value)
              }
              placeholder={
                t('presentation.markdownEditorPlaceholder') ||
                'Presentation content in Markdown...'
              }
              className="flex-1 w-full p-4 font-mono text-xs bg-transparent text-stone-800 dark:text-stone-200 focus:outline-none resize-none leading-relaxed"
            />
          </div>
        )}
      </div>

      {/* Speaker Notes Drawer */}
      {showSpeakerNotes && (
        <div className="px-6 py-3.5 bg-light-secondary dark:bg-[#14100d] border-t border-amber-500/30 text-xs text-stone-700 dark:text-stone-300 flex items-start space-x-3 flex-shrink-0 animate-fadeIn shadow-2xl">
          <Quote className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold text-amber-500 uppercase tracking-wider block mb-1">
              {(
                t('presentation.speakerNotesForSlide') ||
                'Speaker Notes (Slide {number})'
              ).replace('{number}', String(activeSlideIndex + 1))}
            </span>
            <p className="leading-relaxed">
              {currentSlide.speakerNotes ||
                t('presentation.speakerNotesEmpty') ||
                'No speaker notes for this slide.'}
            </p>
          </div>
        </div>
      )}

      {/* Bottom Filmstrip / Thumbnails Bar */}
      {showFilmstrip && !isFullscreen && slides.length > 1 && (
        <div className="flex items-center space-x-2.5 px-4 py-2.5 bg-light-secondary/80 dark:bg-[#120f0d]/90 backdrop-blur-md border-t border-light-200 dark:border-[#221c16] overflow-x-auto flex-shrink-0 z-10">
          {slides.map((slide, idx) => {
            const isSelected = activeSlideIndex === idx;
            const hasKpi = slide.visuals.some(
              (v) => v.type === 'kpi_grid' || v.type === 'metric_card',
            );
            const hasTable = /\|[^\n]+\|\s*\n\|?\s*:?-{2,}:?/m.test(
              slide.bodyMarkdown,
            );
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveSlideIndex(idx)}
                className={`flex-shrink-0 w-32 h-16 rounded-xl border p-2 text-left transition flex flex-col justify-between ${
                  isSelected
                    ? 'border-amber-500 bg-amber-500/15 ring-2 ring-amber-500/20 shadow-md'
                    : 'border-light-200 dark:border-[#26201a] bg-light-primary dark:bg-[#181410] opacity-70 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-mono font-bold text-amber-500">
                  <span>
                    {idx + 1} • {slide.layout}
                  </span>
                  <span className="flex items-center space-x-0.5">
                    {slide.charts.length > 0 && (
                      <BarChart2 className="w-3 h-3" />
                    )}
                    {slide.mermaidDiagrams.length > 0 && (
                      <Workflow className="w-3 h-3" />
                    )}
                    {hasKpi && <Gauge className="w-3 h-3" />}
                    {hasTable && <Table2 className="w-3 h-3" />}
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-stone-800 dark:text-stone-200 line-clamp-2 leading-tight">
                  {slide.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PresentationCanvas;
