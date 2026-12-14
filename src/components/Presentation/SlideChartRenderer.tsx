'use client';

import React, { useState } from 'react';
import {
  BarChart2,
  TrendingUp,
  PieChart,
  ShieldCheck,
  Quote,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { safeHostname } from '@/lib/presentation/slideParser';
import type {
  GroundedDataPoint,
  GroundedChartSeries,
  GroundedChartData,
} from '@/lib/presentation/types';

export type { GroundedDataPoint, GroundedChartSeries, GroundedChartData };

interface SlideChartRendererProps {
  chartData: GroundedChartData;
  sources?: any[];
  onHoverSource?: (index: number | null) => void;
  onClickSource?: (index: number) => void;
  accentColor?: string;
  isLightTheme?: boolean;
}

const DEFAULT_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#f87171',
  '#fb923c',
  '#2dd4bf',
  '#818cf8',
];

function formatCompactValue(val: number, unit?: string): string {
  const abs = Math.abs(val);
  let numStr: string;
  if (abs >= 1_000_000) numStr = `${(val / 1_000_000).toFixed(1)}M`;
  else if (abs >= 1_000) numStr = `${(val / 1_000).toFixed(1)}k`;
  else if (!Number.isInteger(val)) numStr = val.toFixed(1);
  else numStr = String(val);

  return unit ? `${numStr} ${unit}` : numStr;
}

export const SlideChartRenderer: React.FC<SlideChartRendererProps> = ({
  chartData,
  sources = [],
  onHoverSource,
  onClickSource,
  accentColor = '#38bdf8',
  isLightTheme = false,
}) => {
  const { t } = useTranslation();
  const [activeTooltip, setActiveTooltip] = useState<{
    point: GroundedDataPoint;
    seriesName: string;
    x: number;
    y: number;
  } | null>(null);

  const series = Array.isArray(chartData.series) ? chartData.series : [];
  const primarySeries = series[0]?.data || [];

  if (primarySeries.length === 0) {
    return null;
  }

  const cardSurfaceClass = isLightTheme
    ? 'bg-white/90 border-slate-200 text-slate-900 shadow-sm'
    : 'bg-black/25 backdrop-blur-md border-white/10 text-stone-100 shadow-lg';

  const headingTextClass = isLightTheme ? 'text-slate-900' : 'text-white';
  const mutedTextClass = isLightTheme ? 'text-slate-500' : 'text-stone-400';
  const labelTextClass = isLightTheme ? 'text-slate-700' : 'text-stone-300';
  const barTrackClass = isLightTheme ? 'bg-slate-100' : 'bg-white/5';
  const borderDividerClass = isLightTheme
    ? 'border-slate-200'
    : 'border-white/10';
  const badgeClass = isLightTheme
    ? 'bg-blue-50 border-blue-200 text-blue-700'
    : 'bg-amber-500/20 border-amber-500/40 text-amber-300';

  if (primarySeries.length === 1 && series.length === 1) {
    const single = primarySeries[0];
    return (
      <div
        className={`my-2 p-4 rounded-2xl border flex flex-col justify-between ${cardSurfaceClass}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center space-x-2 min-w-0">
            <TrendingUp
              className="w-4 h-4 shrink-0"
              style={{ color: accentColor }}
            />
            <h4
              className={`text-xs sm:text-sm font-bold tracking-wide truncate ${headingTextClass}`}
            >
              {chartData.title ||
                t('presentation.chartKeyMetricFallback') ||
                'Key Metric'}
            </h4>
          </div>
          {chartData.verifiedFromSearch && (
            <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[10px] font-semibold shrink-0">
              <ShieldCheck className="w-3 h-3" />
              <span>{t('presentation.chartVerifiedBadge') || 'Verified'}</span>
            </div>
          )}
        </div>

        <div
          className={`my-1.5 p-3 rounded-xl border flex items-center justify-between gap-3 ${barTrackClass} ${borderDividerClass}`}
        >
          <div className="min-w-0">
            <span
              className={`text-xs sm:text-sm font-semibold block truncate ${headingTextClass}`}
            >
              {single.label}
            </span>
            {chartData.yAxisLabel && (
              <span
                className={`text-[11px] font-mono block mt-0.5 ${mutedTextClass}`}
              >
                {chartData.yAxisLabel}
              </span>
            )}
          </div>
          <div className="flex items-baseline space-x-2 shrink-0">
            <span
              className="text-2xl sm:text-3xl font-extrabold font-mono"
              style={{ color: accentColor }}
            >
              {formatCompactValue(single.value, single.unit || chartData.unit)}
            </span>
            {single.sourceIndex && (
              <button
                type="button"
                onClick={() =>
                  onClickSource && onClickSource(single.sourceIndex!)
                }
                className={`px-1.5 py-0.5 rounded border text-xs font-mono font-bold ${badgeClass}`}
              >
                [{single.sourceIndex}]
              </button>
            )}
          </div>
        </div>

        {single.exactQuote && (
          <p
            className={`text-[11px] italic flex items-start space-x-1.5 pt-2 border-t ${borderDividerClass} ${labelTextClass}`}
          >
            <Quote
              className="w-3 h-3 shrink-0 mt-0.5"
              style={{ color: accentColor }}
            />
            <span>&ldquo;{single.exactQuote}&rdquo;</span>
          </p>
        )}
      </div>
    );
  }

  const allValues = series.flatMap((s) => s.data.map((d) => d.value));
  const minVal = Math.min(0, ...allValues);
  const maxVal = Math.max(0, ...allValues);
  const valueRange = maxVal - minVal || 1;
  const zeroRatio = (0 - minVal) / valueRange; // 0 when all values >= 0

  const positiveSum = primarySeries.reduce(
    (acc, curr) => acc + Math.max(0, curr.value),
    0,
  );
  const isMultiSeries = series.length > 1;

  const getSourceInfo = (index?: number) => {
    if (
      !index ||
      !Array.isArray(sources) ||
      index > sources.length ||
      index < 1
    )
      return null;
    return sources[index - 1];
  };

  const handlePointMouseEnter = (
    point: GroundedDataPoint,
    seriesName: string,
    e: React.MouseEvent,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setActiveTooltip({
      point,
      seriesName,
      x: rect.left + rect.width / 2,
      y: rect.top,
    });
    if (point.sourceIndex && onHoverSource) {
      onHoverSource(point.sourceIndex);
    }
  };

  const handlePointMouseLeave = () => {
    setActiveTooltip(null);
    if (onHoverSource) {
      onHoverSource(null);
    }
  };

  // Unique category labels aligned by primarySeries
  const categories = primarySeries.map(
    (pt, idx) => pt.label || `Item ${idx + 1}`,
  );

  return (
    <div
      className={`relative my-2 p-4 sm:p-5 rounded-2xl border flex flex-col justify-between overflow-hidden ${cardSurfaceClass}`}
    >
      {/* Chart Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center space-x-2">
            {chartData.type === 'bar' && (
              <BarChart2
                className="w-4 h-4 shrink-0"
                style={{ color: accentColor }}
              />
            )}
            {chartData.type === 'line' && (
              <TrendingUp
                className="w-4 h-4 shrink-0"
                style={{ color: accentColor }}
              />
            )}
            {(chartData.type === 'pie' || chartData.type === 'doughnut') && (
              <PieChart
                className="w-4 h-4 shrink-0"
                style={{ color: accentColor }}
              />
            )}
            <h4
              className={`text-xs sm:text-sm font-bold tracking-wide truncate ${headingTextClass}`}
            >
              {chartData.title ||
                t('presentation.chartDataVisualizationFallback') ||
                'Data Visualization'}
            </h4>
          </div>
          {(chartData.yAxisLabel || chartData.xAxisLabel) && (
            <p className={`text-[10px] mt-0.5 font-mono ${mutedTextClass}`}>
              {[chartData.yAxisLabel, chartData.xAxisLabel]
                .filter(Boolean)
                .join(' • ')}
            </p>
          )}
        </div>

        {chartData.verifiedFromSearch && (
          <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[10px] font-semibold shrink-0">
            <ShieldCheck className="w-3 h-3" />
            <span>
              {t('presentation.chartVerifiedBadge') || 'Verified from Research'}
            </span>
          </div>
        )}
      </div>

      {/* Multi-series legend */}
      {isMultiSeries && (
        <div className="flex flex-wrap items-center gap-3 mb-2 text-[11px]">
          {series.map((s, sIdx) => {
            const color =
              s.color || DEFAULT_COLORS[sIdx % DEFAULT_COLORS.length];
            return (
              <div key={sIdx} className="flex items-center space-x-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className={`font-medium ${labelTextClass}`}>
                  {s.name}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Chart Rendering Area */}
      <div className="w-full min-h-[160px] flex items-end justify-center py-1">
        {/* BAR CHART (supports single & multi-series, plus negative values) */}
        {chartData.type === 'bar' && (
          <div className="w-full flex items-end justify-around gap-2 sm:gap-3 h-44 pt-5 pb-1">
            {categories.map((catLabel, idx) => (
              <div
                key={idx}
                className="flex-1 max-w-[110px] flex flex-col items-center h-full justify-end min-w-0"
              >
                <div
                  className={`w-full flex-1 flex items-end justify-center gap-1 rounded-t-xl p-1 ${barTrackClass}`}
                >
                  {series.map((s, sIdx) => {
                    const pt = s.data[idx];
                    if (!pt) return null;
                    const magnitudePct = Math.max(
                      Math.round((Math.abs(pt.value) / valueRange) * 85),
                      8,
                    );
                    const color =
                      pt.color ||
                      s.color ||
                      (isMultiSeries
                        ? DEFAULT_COLORS[sIdx % DEFAULT_COLORS.length]
                        : DEFAULT_COLORS[idx % DEFAULT_COLORS.length]);

                    return (
                      <div
                        key={sIdx}
                        className="flex-1 max-w-[44px] h-full flex flex-col items-center justify-end group cursor-pointer"
                        onMouseEnter={(e) =>
                          handlePointMouseEnter(pt, s.name || '', e)
                        }
                        onMouseLeave={handlePointMouseLeave}
                        onClick={() =>
                          pt.sourceIndex &&
                          onClickSource &&
                          onClickSource(pt.sourceIndex)
                        }
                      >
                        <div className="flex items-center space-x-0.5 mb-1 transition-transform group-hover:scale-105">
                          <span
                            className={`text-[10px] font-mono font-bold ${headingTextClass}`}
                          >
                            {formatCompactValue(
                              pt.value,
                              pt.unit || chartData.unit,
                            )}
                          </span>
                          {pt.sourceIndex && (
                            <span
                              className={`px-1 rounded border font-mono text-[8px] font-bold ${badgeClass}`}
                            >
                              [{pt.sourceIndex}]
                            </span>
                          )}
                        </div>
                        <div
                          className="w-full rounded-t-md transition-all duration-300 group-hover:brightness-110"
                          style={{
                            height: `${magnitudePct}%`,
                            backgroundColor: color,
                            opacity: pt.value < 0 ? 0.65 : 1,
                            boxShadow: `0 0 10px ${color}30`,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                <span
                  className={`text-[10px] mt-1.5 text-center line-clamp-2 font-medium leading-tight ${mutedTextClass}`}
                >
                  {catLabel}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* PIE / DOUGHNUT CHART */}
        {(chartData.type === 'pie' || chartData.type === 'doughnut') && (
          <div className="w-full flex flex-col sm:flex-row items-center justify-around gap-4 py-1">
            <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                {(() => {
                  if (positiveSum <= 0) return null;
                  let accumulatedPercent = 0;
                  return primarySeries.map((point, idx) => {
                    const positiveVal = Math.max(0, point.value);
                    const percent = (positiveVal / positiveSum) * 100;
                    const strokeDasharray = `${percent} ${100 - percent}`;
                    const strokeDashoffset = -accumulatedPercent;
                    accumulatedPercent += percent;
                    const color =
                      point.color ||
                      DEFAULT_COLORS[idx % DEFAULT_COLORS.length];

                    return (
                      <circle
                        key={idx}
                        cx="50"
                        cy="50"
                        r="35"
                        fill="transparent"
                        stroke={color}
                        strokeWidth={
                          chartData.type === 'doughnut' ? '18' : '35'
                        }
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        pathLength="100"
                        className="transition-all duration-300 hover:opacity-80 cursor-pointer"
                        onMouseEnter={(e) =>
                          handlePointMouseEnter(point, series[0]?.name || '', e)
                        }
                        onMouseLeave={handlePointMouseLeave}
                        onClick={() =>
                          point.sourceIndex &&
                          onClickSource &&
                          onClickSource(point.sourceIndex)
                        }
                      />
                    );
                  });
                })()}
              </svg>
              {chartData.type === 'doughnut' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span
                    className={`text-xs font-mono font-bold ${headingTextClass}`}
                  >
                    {formatCompactValue(positiveSum, chartData.unit)}
                  </span>
                  <span
                    className={`text-[9px] uppercase tracking-widest ${mutedTextClass}`}
                  >
                    {t('presentation.chartTotalLabel') || 'Total'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col space-y-1 max-w-xs w-full">
              {primarySeries.map((point, idx) => {
                const positiveVal = Math.max(0, point.value);
                const percent =
                  positiveSum > 0
                    ? Math.round((positiveVal / positiveSum) * 100)
                    : 0;
                const color =
                  point.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];

                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between text-xs space-x-2 p-1.5 rounded-lg transition cursor-pointer ${isLightTheme ? 'hover:bg-slate-100' : 'hover:bg-white/5'}`}
                    onMouseEnter={(e) =>
                      handlePointMouseEnter(point, series[0]?.name || '', e)
                    }
                    onMouseLeave={handlePointMouseLeave}
                    onClick={() =>
                      point.sourceIndex &&
                      onClickSource &&
                      onClickSource(point.sourceIndex)
                    }
                  >
                    <div className="flex items-center space-x-2 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span
                        className={`text-[11px] truncate ${labelTextClass}`}
                      >
                        {point.label}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1 font-mono text-[11px] shrink-0">
                      <span className={`font-bold ${headingTextClass}`}>
                        {percent}%
                      </span>
                      {point.sourceIndex && (
                        <span
                          className={`px-1 rounded border text-[9px] font-bold ${badgeClass}`}
                        >
                          [{point.sourceIndex}]
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LINE CHART (supports multi-series and negative baseline) */}
        {chartData.type === 'line' && (
          <div className="w-full flex flex-col items-center py-1">
            <svg viewBox="0 0 440 140" className="w-full h-36 overflow-visible">
              {[25, 65, 105].map((yPos) => (
                <line
                  key={yPos}
                  x1="24"
                  y1={yPos}
                  x2="416"
                  y2={yPos}
                  stroke={
                    isLightTheme
                      ? 'rgba(15,23,42,0.08)'
                      : 'rgba(255,255,255,0.08)'
                  }
                  strokeDasharray="4 4"
                />
              ))}

              {minVal < 0 && maxVal > 0 && (
                <line
                  x1="24"
                  y1={115 - zeroRatio * 90}
                  x2="416"
                  y2={115 - zeroRatio * 90}
                  stroke={
                    isLightTheme
                      ? 'rgba(15,23,42,0.2)'
                      : 'rgba(255,255,255,0.2)'
                  }
                  strokeWidth="1"
                />
              )}

              {series.map((s, sIdx) => {
                const lineColor =
                  s.color ||
                  (sIdx === 0
                    ? accentColor
                    : DEFAULT_COLORS[sIdx % DEFAULT_COLORS.length]);
                const step = 392 / Math.max(s.data.length - 1, 1);
                const points = s.data.map((pt, i) => {
                  const x = s.data.length === 1 ? 220 : 24 + i * step;
                  const y = 115 - ((pt.value - minVal) / valueRange) * 90;
                  return { x, y, pt };
                });

                const d = points
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                  .join(' ');

                return (
                  <g key={sIdx}>
                    <path
                      d={d}
                      fill="none"
                      stroke={lineColor}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {points.map((p, idx) => (
                      <g
                        key={idx}
                        className="cursor-pointer group"
                        onMouseEnter={(e) =>
                          handlePointMouseEnter(p.pt, s.name || '', e)
                        }
                        onMouseLeave={handlePointMouseLeave}
                        onClick={() =>
                          p.pt.sourceIndex &&
                          onClickSource &&
                          onClickSource(p.pt.sourceIndex)
                        }
                      >
                        <circle cx={p.x} cy={p.y} r="12" fill="transparent" />
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r="4.5"
                          fill={isLightTheme ? '#ffffff' : '#0f172a'}
                          stroke={lineColor}
                          strokeWidth="2.5"
                          className="transition-transform duration-150 group-hover:scale-125"
                        />
                        <text
                          x={p.x}
                          y={p.y - 10}
                          textAnchor="middle"
                          fill={isLightTheme ? '#0f172a' : '#e2e8f0'}
                          fontSize="10"
                          fontFamily="monospace"
                          fontWeight="bold"
                        >
                          {formatCompactValue(p.pt.value)}
                        </text>
                      </g>
                    ))}
                  </g>
                );
              })}
            </svg>
            <div
              className={`w-full flex justify-between text-[10px] mt-1 px-2 font-medium ${mutedTextClass}`}
            >
              {primarySeries.map((p, i) => (
                <span key={i} className="text-center truncate max-w-[90px]">
                  {p.label}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Floating Grounded Tooltip */}
      {activeTooltip && (
        <div
          className="fixed z-50 transform -translate-x-1/2 -translate-y-full mb-2 pointer-events-none transition-all"
          style={{
            left: `${activeTooltip.x}px`,
            top: `${activeTooltip.y - 10}px`,
          }}
        >
          <div className="p-3 rounded-xl bg-[#1e1b18] border border-amber-500/40 shadow-2xl text-left max-w-xs text-xs text-stone-200 backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 font-bold text-white mb-1">
              <span>
                {activeTooltip.seriesName
                  ? `${activeTooltip.seriesName} • `
                  : ''}
                {activeTooltip.point.label}
              </span>
              <span className="font-mono text-amber-400">
                {formatCompactValue(
                  activeTooltip.point.value,
                  activeTooltip.point.unit || chartData.unit,
                )}
              </span>
            </div>

            {activeTooltip.point.exactQuote && (
              <div className="mt-2 pt-2 border-t border-white/10 text-[11px] text-stone-300 flex items-start space-x-1.5">
                <Quote className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <p className="italic leading-relaxed">
                  &ldquo;{activeTooltip.point.exactQuote}&rdquo;
                </p>
              </div>
            )}

            {activeTooltip.point.sourceIndex && (
              <div className="mt-2 flex items-center justify-between text-[10px] text-amber-400 font-semibold">
                <span>
                  {(
                    t('presentation.chartSourceNumber') || 'Source [{index}]'
                  ).replace('{index}', String(activeTooltip.point.sourceIndex))}
                </span>
                {safeHostname(
                  getSourceInfo(activeTooltip.point.sourceIndex)?.metadata?.url,
                ) && (
                  <span className="text-stone-400 font-mono truncate max-w-[120px]">
                    {safeHostname(
                      getSourceInfo(activeTooltip.point.sourceIndex)?.metadata
                        ?.url,
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Sources */}
      {chartData.sourceCitations && chartData.sourceCitations.length > 0 && (
        <div
          className={`mt-2.5 pt-2.5 border-t ${borderDividerClass} flex items-center justify-between gap-2 text-[11px] ${mutedTextClass}`}
        >
          <div className="flex items-center flex-wrap gap-1.5">
            <span className={`font-medium ${labelTextClass}`}>
              {t('presentation.chartSourceFooter') || 'Data Source:'}
            </span>
            {chartData.sourceCitations.map((idx) => {
              const src = getSourceInfo(idx);
              const host = safeHostname(src?.metadata?.url);
              return (
                <button
                  key={idx}
                  type="button"
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold cursor-pointer transition ${badgeClass}`}
                  onMouseEnter={() => onHoverSource && onHoverSource(idx)}
                  onMouseLeave={() => onHoverSource && onHoverSource(null)}
                  onClick={() => onClickSource && onClickSource(idx)}
                  title={
                    src?.metadata?.title ||
                    (
                      t('presentation.chartSourceNumber') || 'Source [{index}]'
                    ).replace('{index}', String(idx))
                  }
                >
                  [{idx}]{host ? ` ${host}` : ''}
                </button>
              );
            })}
          </div>

          <span
            className={`text-[10px] hidden sm:inline shrink-0 ${mutedTextClass}`}
          >
            {t('presentation.chartHoverHint') ||
              'Hover over a bar or point to see the exact quote'}
          </span>
        </div>
      )}
    </div>
  );
};

export default SlideChartRenderer;
