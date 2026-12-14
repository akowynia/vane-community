'use client';

import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { sanitizeExternalUrl } from '@/lib/presentation/slideParser';
import type { VisualBlockData } from '@/lib/presentation/types';
import {
  Layers,
  Cpu,
  Shield,
  Workflow,
  TrendingUp,
  Sparkles,
  GitBranch,
  Network,
  Database,
  Lock,
  Globe,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  ChevronRight,
} from 'lucide-react';

export type { VisualBlockData };

interface SlideVisualRendererProps {
  data: VisualBlockData;
  accentColor?: string;
  isLightTheme?: boolean;
  onHoverSource?: (index: number | null) => void;
  onClickSource?: (index: number) => void;
}

const iconMap: Record<string, any> = {
  Layers,
  Cpu,
  Shield,
  Workflow,
  TrendingUp,
  Sparkles,
  GitBranch,
  Network,
  Database,
  Lock,
  Globe,
};

export const SlideVisualRenderer: React.FC<SlideVisualRendererProps> = ({
  data,
  accentColor = '#38bdf8',
  isLightTheme = false,
  onHoverSource,
  onClickSource,
}) => {
  const { t } = useTranslation();
  const IconComponent =
    data.icon && iconMap[data.icon] ? iconMap[data.icon] : Sparkles;

  const containerClass = isLightTheme
    ? 'bg-white/90 border-slate-200 text-slate-900 shadow-sm'
    : 'bg-black/25 backdrop-blur-md border-white/10 text-stone-100 shadow-lg';

  const subCardClass = isLightTheme
    ? 'bg-slate-50/90 border-slate-200/90 text-slate-800'
    : 'bg-white/5 border-white/10 text-stone-100';

  const headingClass = isLightTheme ? 'text-slate-900' : 'text-white';
  const bodyTextClass = isLightTheme ? 'text-slate-600' : 'text-stone-300';
  const mutedTextClass = isLightTheme ? 'text-slate-500' : 'text-stone-400';
  const dividerClass = isLightTheme ? 'border-slate-200' : 'border-white/10';
  const sourceBadgeClass = isLightTheme
    ? 'bg-blue-50 border-blue-200 text-blue-700'
    : 'bg-amber-500/20 border-amber-500/30 text-amber-300';

  const safeLicenseUrl = sanitizeExternalUrl(data.licenseInfo?.sourceUrl);

  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const cards = Array.isArray(data.cards) ? data.cards : [];
  const columns = Array.isArray(data.columns) ? data.columns : [];

  const metricColsClass =
    metrics.length === 1
      ? 'grid-cols-1'
      : metrics.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : metrics.length === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : 'grid-cols-1 sm:grid-cols-3';

  const cardsColsClass =
    cards.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : cards.length >= 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-3';

  return (
    <div
      className={`my-2 p-4 sm:p-5 rounded-2xl border flex flex-col justify-between ${containerClass}`}
    >
      {/* Visual Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-start space-x-2.5 min-w-0">
          <div
            className={`p-2 rounded-xl border shadow-sm shrink-0 ${dividerClass}`}
            style={{ backgroundColor: `${accentColor}20` }}
          >
            <IconComponent className="w-4 h-4" style={{ color: accentColor }} />
          </div>
          <div className="min-w-0">
            <h4
              className={`text-xs sm:text-sm font-bold tracking-wide truncate ${headingClass}`}
            >
              {data.title}
            </h4>
            {data.description && (
              <p className={`text-xs mt-0.5 leading-relaxed ${bodyTextClass}`}>
                {data.description}
              </p>
            )}
          </div>
        </div>

        {data.badge && (
          <span
            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${subCardClass} ${mutedTextClass}`}
          >
            {data.badge}
          </span>
        )}
      </div>

      {/* KPI / Metric Grid */}
      {metrics.length > 0 && (
        <div className={`grid ${metricColsClass} gap-3 my-1.5`}>
          {metrics.map((metric, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border flex flex-col justify-between transition ${subCardClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span
                  className={`text-[11px] font-semibold uppercase tracking-wide truncate ${mutedTextClass}`}
                >
                  {metric.label}
                </span>
                {metric.sourceIndex && (
                  <button
                    type="button"
                    onMouseEnter={() =>
                      onHoverSource && onHoverSource(metric.sourceIndex!)
                    }
                    onMouseLeave={() => onHoverSource && onHoverSource(null)}
                    onClick={() =>
                      onClickSource && onClickSource(metric.sourceIndex!)
                    }
                    className={`px-1.5 py-0.2 rounded border text-[9px] font-mono font-bold shrink-0 ${sourceBadgeClass}`}
                  >
                    [{metric.sourceIndex}]
                  </button>
                )}
              </div>

              <div className="flex items-baseline flex-wrap gap-2 my-0.5">
                <span
                  className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight"
                  style={{ color: accentColor }}
                >
                  {metric.value}
                </span>
                {metric.delta && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500">
                    {metric.delta}
                  </span>
                )}
              </div>

              {metric.detail && (
                <p className={`text-[11px] leading-snug mt-1 ${bodyTextClass}`}>
                  {metric.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Process Flow Steps */}
      {steps.length > 0 && (
        <div
          className={`grid gap-2.5 my-1.5 ${
            steps.length <= 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : steps.length === 4
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                : 'grid-cols-1 sm:grid-cols-3 lg:grid-cols-5'
          }`}
        >
          {steps.map((step, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border flex flex-col justify-between relative ${subCardClass}`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span
                      className="w-5 h-5 rounded-full text-[10px] font-bold font-mono flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${accentColor}25`,
                        color: accentColor,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span
                      className={`text-xs font-bold truncate ${headingClass}`}
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < steps.length - 1 && (
                    <ChevronRight
                      className={`w-3.5 h-3.5 hidden sm:block shrink-0 ${mutedTextClass}`}
                    />
                  )}
                </div>
                <p className={`text-[11px] leading-snug ${bodyTextClass}`}>
                  {step.desc}
                </p>
              </div>
              {step.meta && (
                <span
                  className={`mt-2 text-[10px] font-mono font-semibold ${mutedTextClass}`}
                >
                  {step.meta}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Two-Column Comparison */}
      {columns.length >= 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-1.5">
          {columns.slice(0, 2).map((col, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border flex flex-col justify-between ${subCardClass}`}
              style={{
                borderTopWidth: '3px',
                borderTopColor: idx === 0 ? accentColor : '#f59e0b',
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <h5
                  className={`text-xs sm:text-sm font-bold truncate ${headingClass}`}
                >
                  {col.title}
                </h5>
                {col.badge && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                    style={{
                      backgroundColor: `${idx === 0 ? accentColor : '#f59e0b'}20`,
                      color: idx === 0 ? accentColor : '#f59e0b',
                    }}
                  >
                    {col.badge}
                  </span>
                )}
              </div>
              <ul className={`space-y-1.5 text-xs ${bodyTextClass}`}>
                {col.items.map((item, iIdx) => (
                  <li key={iIdx} className="flex items-start space-x-2">
                    <ArrowRight
                      className="w-3 h-3 shrink-0 mt-1"
                      style={{ color: idx === 0 ? accentColor : '#f59e0b' }}
                    />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* Concept & Comparison Cards */}
      {cards.length > 0 && (
        <div className={`grid ${cardsColsClass} gap-3 my-1.5`}>
          {cards.map((card, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border flex flex-col justify-between transition shadow-sm ${subCardClass}`}
            >
              <div>
                <h5
                  className={`text-xs font-bold mb-1 tracking-wide ${headingClass}`}
                >
                  {card.title}
                </h5>
                {card.description && (
                  <p className={`text-[11px] leading-relaxed ${bodyTextClass}`}>
                    {card.description}
                  </p>
                )}
              </div>
              {card.impact && (
                <div
                  className={`mt-2.5 pt-1.5 border-t ${dividerClass} flex items-center space-x-1`}
                >
                  <span
                    className="text-[10px] font-mono font-semibold"
                    style={{ color: accentColor }}
                  >
                    {card.impact}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* License / Legal Attribution Footer */}
      {data.licenseInfo && (
        <div
          className={`mt-3 pt-2.5 border-t ${dividerClass} flex items-center justify-between text-[10px] ${mutedTextClass}`}
        >
          <span className="flex items-center space-x-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            <span>
              {(
                t('presentation.licenseFreeLabel') ||
                'License: {license} (Royalty-free)'
              ).replace('{license}', data.licenseInfo.license)}
            </span>
          </span>
          {safeLicenseUrl && (
            <a
              href={safeLicenseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1 hover:underline"
              style={{ color: accentColor }}
            >
              <span>{t('presentation.sourceLinkLabel') || 'Source'}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};

export default SlideVisualRenderer;
