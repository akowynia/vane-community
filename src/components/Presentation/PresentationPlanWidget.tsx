'use client';

import React, { useEffect, useState } from 'react';
import {
  ListTree,
  Search,
  Sparkles,
  BarChart2,
  Workflow,
  Layers,
  Table as TableIcon,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  Gauge,
  Columns,
  GitBranch,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type {
  PlannedSlide,
  PresentationPlanResult,
} from '@/lib/agents/scratchpad/presentationPlanner';
import type { SlideLayout, SlideVisualType } from '@/lib/presentation/types';

interface PresentationPlanWidgetProps {
  plan: PresentationPlanResult;
  onAcceptPlan: (approvedPlan: PresentationPlanResult) => void;
  isAccepting?: boolean;
  disabled?: boolean;
}

const visualIconMap: Record<string, any> = {
  hero: Sparkles,
  chart: BarChart2,
  metrics: Gauge,
  mermaid: Workflow,
  infographic: Layers,
  process: GitBranch,
  comparison: Columns,
  table: TableIcon,
  cards: ListTree,
  bullet_summary: ListTree,
};

const VISUAL_TYPE_OPTIONS: SlideVisualType[] = [
  'hero',
  'chart',
  'metrics',
  'table',
  'process',
  'cards',
  'comparison',
  'mermaid',
  'bullet_summary',
];

const LAYOUT_OPTIONS: SlideLayout[] = [
  'hero',
  'split',
  'two-column',
  'kpi',
  'timeline',
  'table',
  'diagram',
  'closing',
  'content',
];

export const PresentationPlanWidget: React.FC<PresentationPlanWidgetProps> = ({
  plan,
  onAcceptPlan,
  isAccepting = false,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const [expandedSlideIndex, setExpandedSlideIndex] = useState<number | null>(
    0,
  );
  const [draftPlan, setDraftPlan] = useState<PresentationPlanResult>(plan);
  const [newQuery, setNewQuery] = useState('');

  useEffect(() => {
    setDraftPlan(plan);
  }, [plan]);

  const slides = draftPlan.slides || [];
  const queries = draftPlan.researchQueries || [];

  const updateSlide = (index: number, patch: Partial<PlannedSlide>) => {
    setDraftPlan((prev) => ({
      ...prev,
      slides: prev.slides.map((s, idx) =>
        idx === index ? { ...s, ...patch } : s,
      ),
    }));
  };

  const moveSlide = (index: number, dir: 'up' | 'down') => {
    const target = dir === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= slides.length) return;
    setDraftPlan((prev) => {
      const next = [...prev.slides];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        slides: next.map((s, idx) => ({ ...s, slideNumber: idx + 1 })),
      };
    });
    setExpandedSlideIndex(target);
  };

  const removeSlide = (index: number) => {
    if (slides.length <= 3) return;
    setDraftPlan((prev) => ({
      ...prev,
      slides: prev.slides
        .filter((_, idx) => idx !== index)
        .map((s, idx) => ({ ...s, slideNumber: idx + 1 })),
    }));
    setExpandedSlideIndex(null);
  };

  const addSlide = () => {
    if (slides.length >= 20) return;
    const nextNum = slides.length + 1;
    const newSlide: PlannedSlide = {
      slideNumber: nextNum,
      title: (
        t('presentation.topicNumberFallback') || 'Topic {number}'
      ).replace('{number}', String(nextNum)),
      goal: 'Present concrete evidence and actionable takeaway',
      layout: 'split',
      visualType: 'cards',
      visualDescription: 'Structured visual cards with key metrics',
      keyPoints: ['Key mechanism or insight'],
    };
    setDraftPlan((prev) => ({
      ...prev,
      slides: [...prev.slides, newSlide],
    }));
    setExpandedSlideIndex(slides.length);
  };

  const removeQuery = (qIdx: number) => {
    setDraftPlan((prev) => ({
      ...prev,
      researchQueries: prev.researchQueries.filter((_, idx) => idx !== qIdx),
    }));
  };

  const addQuery = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newQuery.trim();
    if (!trimmed) return;
    setDraftPlan((prev) => ({
      ...prev,
      researchQueries: [...prev.researchQueries, trimmed],
    }));
    setNewQuery('');
  };

  return (
    <div className="my-4 p-5 rounded-3xl bg-light-secondary dark:bg-[#14100d] border border-amber-500/40 shadow-xl text-stone-900 dark:text-stone-100 transition-all">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-light-200 dark:border-[#221c16]">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-xl bg-gradient-to-tr from-amber-500/20 to-orange-500/10 text-amber-500 border border-amber-500/30">
            <ListTree className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-stone-900 dark:text-white">
              {t('presentation.slideOutlineTitle') ||
                'Presentation Outline (Slide Plan)'}
            </h4>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {draftPlan.summary ||
                (
                  t('presentation.planOutlineFallback') ||
                  'Outline ({count} slides)'
                ).replace('{count}', String(slides.length))}
            </p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-bold font-mono shrink-0">
          {(t('presentation.slidesCountBadge') || '{count} slides').replace(
            '{count}',
            String(slides.length),
          )}
        </span>
      </div>

      {/* Planned Slides List */}
      <div className="mt-4 space-y-2.5 max-h-96 overflow-y-auto pr-1">
        {slides.map((slide, idx) => {
          const isExpanded = expandedSlideIndex === idx;
          const VisualIcon = visualIconMap[slide.visualType] || Layers;

          return (
            <div
              key={idx}
              className={`rounded-2xl border transition-all overflow-hidden ${
                isExpanded
                  ? 'border-amber-500/50 bg-amber-500/5 shadow-sm'
                  : 'border-light-200 dark:border-[#241e18] bg-light-primary dark:bg-[#181410] hover:border-amber-500/30'
              }`}
            >
              {/* Slide Item Header */}
              <div className="p-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedSlideIndex(isExpanded ? null : idx)}
                  className="flex items-center space-x-3 truncate flex-1 text-left"
                >
                  <span className="w-6 h-6 rounded-full bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 text-amber-500 text-xs font-mono font-bold flex items-center justify-center flex-shrink-0">
                    {slide.slideNumber || idx + 1}
                  </span>
                  <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    {slide.title}
                  </span>
                </button>

                <div className="flex items-center space-x-1 flex-shrink-0">
                  <div className="hidden sm:flex items-center space-x-1 px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-stone-500 dark:text-stone-400">
                    <VisualIcon className="w-3 h-3 text-amber-500" />
                    <span className="capitalize">{slide.visualType}</span>
                  </div>
                  {!disabled && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSlide(idx, 'up')}
                        className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-stone-400 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === slides.length - 1}
                        onClick={() => moveSlide(idx, 'down')}
                        className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-stone-400 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {slides.length > 3 && (
                        <button
                          type="button"
                          onClick={() => removeSlide(idx)}
                          title={
                            t('presentation.planRemoveSlide') || 'Remove slide'
                          }
                          className="p-1 rounded hover:bg-red-500/10 text-stone-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSlideIndex(isExpanded ? null : idx)
                    }
                    className="p-1 text-stone-400"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Slide Expanded Details & Inline Editor */}
              {isExpanded && (
                <div className="px-4 pb-4 pt-2 border-t border-black/5 dark:border-white/5 text-xs text-stone-600 dark:text-stone-300 space-y-2.5">
                  {!disabled ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={slide.title}
                        onChange={(e) =>
                          updateSlide(idx, { title: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2b241d] bg-light-secondary dark:bg-[#120f0d] text-xs font-semibold text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                      <div className="flex items-center space-x-2">
                        <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider shrink-0">
                          {t('presentation.planGoalLabel') || 'Goal:'}
                        </span>
                        <input
                          type="text"
                          value={slide.goal}
                          onChange={(e) =>
                            updateSlide(idx, { goal: e.target.value })
                          }
                          className="flex-1 px-2.5 py-1 rounded-lg border border-light-200 dark:border-[#2b241d] bg-light-secondary dark:bg-[#120f0d] text-[11px] text-stone-700 dark:text-stone-300 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={slide.visualType}
                          onChange={(e) =>
                            updateSlide(idx, {
                              visualType: e.target.value as SlideVisualType,
                            })
                          }
                          className="px-2 py-1 rounded-lg border border-light-200 dark:border-[#2b241d] bg-light-secondary dark:bg-[#120f0d] text-[11px] text-stone-700 dark:text-stone-200"
                        >
                          {VISUAL_TYPE_OPTIONS.map((vt) => (
                            <option key={vt} value={vt}>
                              {vt}
                            </option>
                          ))}
                        </select>
                        <select
                          value={slide.layout || 'content'}
                          onChange={(e) =>
                            updateSlide(idx, {
                              layout: e.target.value as SlideLayout,
                            })
                          }
                          className="px-2 py-1 rounded-lg border border-light-200 dark:border-[#2b241d] bg-light-secondary dark:bg-[#120f0d] text-[11px] text-stone-700 dark:text-stone-200"
                        >
                          {LAYOUT_OPTIONS.map((lo) => (
                            <option key={lo} value={lo}>
                              layout: {lo}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start space-x-1.5">
                      <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider">
                        {t('presentation.planGoalLabel') || 'Goal:'}
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {slide.goal}
                      </span>
                    </div>
                  )}

                  {slide.visualDescription && (
                    <div className="p-2 rounded-xl bg-black/5 dark:bg-white/5 text-[11px] text-stone-500 dark:text-stone-400 flex items-center space-x-1.5">
                      <VisualIcon className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                      <span>{slide.visualDescription}</span>
                    </div>
                  )}

                  {Array.isArray(slide.keyPoints) &&
                    slide.keyPoints.length > 0 && (
                      <ul className="list-disc list-inside space-y-1 text-[11px] text-stone-600 dark:text-stone-300">
                        {slide.keyPoints.map((pt, pIdx) => (
                          <li key={pIdx} className="line-clamp-2">
                            {pt}
                          </li>
                        ))}
                      </ul>
                    )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!disabled && slides.length < 20 && (
        <button
          type="button"
          onClick={addSlide}
          className="mt-2.5 inline-flex items-center space-x-1.5 text-[11px] font-semibold text-amber-500 hover:text-amber-400 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>
            {t('presentation.planAddSlide') || 'Add slide to outline'}
          </span>
        </button>
      )}

      {/* Deep Research Plan Queries */}
      <div className="mt-4 p-4 rounded-2xl bg-black/5 dark:bg-[#181410] border border-light-200 dark:border-[#221c16]">
        <div className="flex items-center space-x-2 text-xs font-bold text-stone-800 dark:text-stone-200 mb-2">
          <Search className="w-3.5 h-3.5 text-amber-500" />
          <span>
            {t('presentation.researchPlanTitle') ||
              'Research Query Plan (Deep Research)'}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {queries.map((q, qIdx) => (
            <span
              key={qIdx}
              className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/5 text-[11px] text-stone-600 dark:text-stone-300 font-mono flex items-center space-x-1.5"
            >
              <span>{q}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeQuery(qIdx)}
                  className="text-stone-400 hover:text-red-500"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        {!disabled && (
          <form
            onSubmit={addQuery}
            className="mt-2.5 flex items-center space-x-2"
          >
            <input
              type="text"
              value={newQuery}
              onChange={(e) => setNewQuery(e.target.value)}
              placeholder={
                t('presentation.planAddQueryPlaceholder') ||
                'Add custom research query...'
              }
              className="flex-1 px-2.5 py-1 rounded-lg border border-light-200 dark:border-[#2b241d] bg-light-primary dark:bg-[#120f0d] text-[11px] text-stone-800 dark:text-stone-200 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={!newQuery.trim()}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-500 text-[11px] font-semibold hover:bg-amber-500/25 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>

      {/* Footer Accept Action */}
      <div className="mt-5 pt-4 border-t border-light-200 dark:border-[#221c16] flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-stone-400">
          {t('presentation.planEditHint') ||
            'Edit slides inline, ask for revisions in chat, or accept to generate'}
        </span>

        <button
          type="button"
          disabled={disabled || isAccepting}
          onClick={() => onAcceptPlan(draftPlan)}
          className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 font-bold text-xs hover:brightness-110 active:scale-95 transition shadow-lg shadow-amber-500/25 disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          <span>
            {isAccepting
              ? t('presentation.acceptingPlan') || 'Launching Deep Research...'
              : t('presentation.acceptPlanAndGenerate') ||
                'Accept Plan & Generate Presentation'}
          </span>
          {!isAccepting && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

export default PresentationPlanWidget;
