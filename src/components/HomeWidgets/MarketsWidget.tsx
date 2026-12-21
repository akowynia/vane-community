'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  DEFAULT_MARKET_SYMBOLS,
  HomeWidgetVariant,
  MarketsWidgetSettings,
  MarketsWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './WidgetCardShell';

interface MarketQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
}

interface MarketsWidgetProps {
  variant?: MarketsWidgetVariant;
  settings?: MarketsWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const formatPrice = (price: number, currency: string) => {
  const decimals = price < 10 ? 4 : price < 1000 ? 2 : 2;
  const formatted = price.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency ? `${formatted} ${currency}` : formatted;
};

const MarketsWidget: React.FC<MarketsWidgetProps> = ({
  variant = 'list',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}) => {
  const { t } = useTranslation();
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const symbols =
    settings?.symbols && settings.symbols.length > 0
      ? settings.symbols
      : DEFAULT_MARKET_SYMBOLS;

  const symbolsKey = symbols.join(',');

  const fetchQuotes = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(
        `/api/widgets/markets?symbols=${encodeURIComponent(symbolsKey)}`,
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setQuotes(Array.isArray(data?.quotes) ? data.quotes : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [symbolsKey]);

  useEffect(() => {
    fetchQuotes();
    const timer = setInterval(fetchQuotes, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [fetchQuotes]);

  const primary = quotes[0];
  const rest = quotes.slice(1, 4);

  return (
    <WidgetCardShell
      type="markets"
      title={t('widgets.marketsTitle') || 'Markets'}
      variant={variant}
      loading={loading}
      onRefresh={fetchQuotes}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className="min-h-[128px]"
    >
      {loading ? (
        <div className="animate-pulse space-y-2 py-1">
          <div className="h-4 w-full rounded bg-light-200 dark:bg-[#25201a]" />
          <div className="h-4 w-5/6 rounded bg-light-200 dark:bg-[#25201a]" />
          <div className="h-4 w-4/6 rounded bg-light-200 dark:bg-[#25201a]" />
        </div>
      ) : error || quotes.length === 0 ? (
        <div className="my-auto text-xs text-black/55 dark:text-stone-400">
          {t('widgets.couldNotLoadMarkets') || 'Could not load market data.'}
        </div>
      ) : variant === 'highlight' && primary ? (
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-black dark:text-stone-100 truncate">
                {primary.symbol}
              </div>
              <div className="text-[10px] text-black/50 dark:text-stone-400 truncate">
                {primary.name}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-base font-medium tabular-nums text-black dark:text-stone-100">
                {formatPrice(primary.price, primary.currency)}
              </div>
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
                  primary.changePercent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {primary.changePercent >= 0 ? (
                  <TrendingUp size={11} />
                ) : (
                  <TrendingDown size={11} />
                )}
                <span>
                  {primary.changePercent >= 0 ? '+' : ''}
                  {primary.changePercent.toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          {rest.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-200/50 dark:border-[#28221b]/60">
              {rest.map((q) => (
                <div key={q.symbol} className="min-w-0">
                  <div className="text-[10px] text-black/55 dark:text-stone-400 truncate">
                    {q.symbol}
                  </div>
                  <div
                    className={`text-[11px] font-medium tabular-nums ${
                      q.changePercent >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {q.changePercent >= 0 ? '+' : ''}
                    {q.changePercent.toFixed(2)}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {quotes.slice(0, 4).map((q) => {
            const positive = q.changePercent >= 0;
            return (
              <div
                key={q.symbol}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-medium text-black/85 dark:text-stone-200 truncate">
                  {q.symbol}
                </span>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-black/70 dark:text-stone-300">
                    {q.price.toLocaleString(undefined, {
                      maximumFractionDigits: q.price < 10 ? 4 : 2,
                    })}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      positive
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-red-500/15 text-red-700 dark:text-red-400'
                    }`}
                  >
                    {positive ? '+' : ''}
                    {q.changePercent.toFixed(2)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </WidgetCardShell>
  );
};

export default MarketsWidget;
