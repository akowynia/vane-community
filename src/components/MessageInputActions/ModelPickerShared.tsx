'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from '@headlessui/react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Gauge,
  LayoutGrid,
  List,
  Loader2,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { MinimalProvider } from '@/lib/models/types';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  getModelSelectorStyle,
  ModelSelectorStyle,
  setModelSelectorStyle,
} from '@/lib/config/clientRegistry';

export interface ModelLimitEntry {
  tokenLimit5h?: number | null;
  tokenLimitWeekly?: number | null;
  tokenLimitPerDay?: number | null;
  maxTokensPerRequest?: number | null;
}

export interface ModelWindowUsageEntry {
  tokensLast5h: number;
  tokensLast24h: number;
  tokensWeekly: number;
}

export interface UsageSummaryData {
  tokensLast5h: number;
  tokensLast24h: number;
  tokensWeekly: number;
  tokensThisMonth: number;
  tokenLimit5h?: number | null;
  tokenLimitPerDay?: number | null;
  tokenLimitWeekly?: number | null;
  tokenLimitPerMonth?: number | null;
  maxTokensPerRequest?: number | null;
  limitsEnforced: boolean;
  effectiveModelLimits: Record<string, ModelLimitEntry>;
  modelUsage: Record<string, ModelWindowUsageEntry>;
}

export const isNumericLimit = (val: unknown): val is number =>
  typeof val === 'number' && Number.isFinite(val) && val >= 0;

export const formatCompactTokens = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    const k = value / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return value.toLocaleString();
};

export interface ModelQuotaMetric {
  id: '5h' | '24h' | 'weekly' | 'perReq';
  label: string;
  used?: number;
  limit: number;
  ratio: number;
  exceeded: boolean;
  warning: boolean;
}

export function buildModelQuotaMetrics(
  modelKey: string,
  usageSummary: UsageSummaryData | null,
  labels: {
    limit5h: string;
    limitDaily: string;
    limitWeekly: string;
    limitPerReq: string;
  },
): ModelQuotaMetric[] {
  if (!usageSummary) return [];
  const limits = usageSummary.effectiveModelLimits?.[modelKey];
  if (!limits) return [];

  const usage = usageSummary.modelUsage?.[modelKey] || {
    tokensLast5h: 0,
    tokensLast24h: 0,
    tokensWeekly: 0,
  };

  const metrics: ModelQuotaMetric[] = [];
  const pushWindowMetric = (
    id: '5h' | '24h' | 'weekly',
    label: string,
    used: number,
    limit: unknown,
  ) => {
    if (!isNumericLimit(limit)) return;
    const ratio = limit === 0 ? 1 : used / limit;
    const exceeded = usageSummary.limitsEnforced && used >= limit;
    const warning = !exceeded && ratio >= 0.8;
    metrics.push({ id, label, used, limit, ratio, exceeded, warning });
  };

  pushWindowMetric(
    '5h',
    labels.limit5h,
    usage.tokensLast5h,
    limits.tokenLimit5h,
  );
  pushWindowMetric(
    '24h',
    labels.limitDaily,
    usage.tokensLast24h,
    limits.tokenLimitPerDay,
  );
  pushWindowMetric(
    'weekly',
    labels.limitWeekly,
    usage.tokensWeekly,
    limits.tokenLimitWeekly,
  );

  if (isNumericLimit(limits.maxTokensPerRequest)) {
    metrics.push({
      id: 'perReq',
      label: labels.limitPerReq,
      limit: limits.maxTokensPerRequest,
      ratio: 0,
      exceeded: false,
      warning: false,
    });
  }

  return metrics;
}

export function parseAuthMeToUsageSummary(
  meData: any,
): UsageSummaryData | null {
  const user = meData?.user;
  if (!user) return null;

  const stats = user.tokenStats || {};
  const effective = user.effectiveLimits || {};

  return {
    tokensLast5h: stats.tokensLast5h || 0,
    tokensLast24h: stats.tokensLast24h || 0,
    tokensWeekly: stats.tokensWeekly || 0,
    tokensThisMonth: stats.tokensThisMonth || 0,
    tokenLimit5h: effective.tokenLimit5h ?? user.tokenLimit5h ?? null,
    tokenLimitPerDay:
      effective.tokenLimitPerDay ?? user.tokenLimitPerDay ?? null,
    tokenLimitWeekly:
      effective.tokenLimitWeekly ?? user.tokenLimitWeekly ?? null,
    tokenLimitPerMonth:
      effective.tokenLimitPerMonth ?? user.tokenLimitPerMonth ?? null,
    maxTokensPerRequest:
      effective.maxTokensPerRequest ?? user.maxTokensPerRequest ?? null,
    limitsEnforced:
      typeof user.limitsEnforced === 'boolean'
        ? user.limitsEnforced
        : user.role !== 'admin',
    effectiveModelLimits: user.effectiveModelLimits || user.modelLimits || {},
    modelUsage: user.modelUsage || {},
  };
}

export function orderProvidersBySelected(
  providers: MinimalProvider[],
  selectedProviderId?: string,
): MinimalProvider[] {
  if (!selectedProviderId) return providers;
  const idx = providers.findIndex((p) => p.id === selectedProviderId);
  if (idx === -1) return providers;
  const current = providers[idx];
  return [current, ...providers.filter((_, i) => i !== idx)];
}

export function filterProviders(
  providers: MinimalProvider[],
  searchQuery: string,
  options?: {
    providerId?: string;
    onlyLimited?: boolean;
    effectiveModelLimits?: Record<string, ModelLimitEntry>;
  },
): MinimalProvider[] {
  const q = searchQuery.trim().toLowerCase();
  const providerId = options?.providerId;
  const onlyLimited = options?.onlyLimited;
  const effectiveModelLimits = options?.effectiveModelLimits;

  return (providers || [])
    .filter((p) => !providerId || providerId === 'all' || p.id === providerId)
    .map((provider) => ({
      ...provider,
      chatModels: (provider?.chatModels || [])
        .filter((model) => model && model.key && model.key !== 'error')
        .filter((model) => {
          if (onlyLimited && !effectiveModelLimits?.[model.key]) {
            return false;
          }
          if (!q) return true;
          const displayName = (model.name || model.key).toLowerCase();
          const modelKey = model.key.toLowerCase();
          const providerName = (provider.name || '').toLowerCase();
          return (
            displayName.includes(q) ||
            modelKey.includes(q) ||
            providerName.includes(q)
          );
        }),
    }))
    .filter((provider) => provider.chatModels.length > 0);
}

export function useProvidersAndUsage(options?: { lazy?: boolean }) {
  const lazy = options?.lazy ?? false;
  const [providers, setProviders] = useState<MinimalProvider[]>([]);
  const [isLoading, setIsLoading] = useState(!lazy);
  const [usageSummary, setUsageSummary] = useState<UsageSummaryData | null>(
    null,
  );
  const hasLoadedProvidersRef = useRef(false);

  const refreshUsage = useCallback(async () => {
    try {
      const meRes = await fetch('/api/auth/me').catch(() => null);
      if (meRes && meRes.ok) {
        const meData = await meRes.json();
        setUsageSummary(parseAuthMeToUsageSummary(meData));
      }
    } catch {
      // Usage summary is optional; fail silently without blocking model selection
    }
  }, []);

  const loadAll = useCallback(async (forceProviders = false) => {
    const shouldFetchProviders =
      forceProviders || !hasLoadedProvidersRef.current;
    try {
      if (shouldFetchProviders) {
        setIsLoading(true);
      }

      const [provRes, meRes] = await Promise.all([
        shouldFetchProviders ? fetch('/api/providers') : Promise.resolve(null),
        fetch('/api/auth/me').catch(() => null),
      ]);

      if (provRes) {
        if (provRes.status === 401) {
          setProviders([]);
        } else if (!provRes.ok) {
          throw new Error('Failed to fetch providers');
        } else {
          const data: { providers: MinimalProvider[] } = await provRes.json();
          setProviders(data.providers || []);
          hasLoadedProvidersRef.current = true;
        }
      }

      if (meRes && meRes.ok) {
        const meData = await meRes.json();
        setUsageSummary(parseAuthMeToUsageSummary(meData));
      }
    } catch (err) {
      console.error('Error loading providers or usage:', err);
    } finally {
      if (shouldFetchProviders) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!lazy) {
      loadAll(true);
    }
  }, [lazy, loadAll]);

  return {
    providers,
    isLoading,
    usageSummary,
    loadAll,
    refreshUsage,
  };
}

export function useModelSelectorStyle(): [
  ModelSelectorStyle,
  (next: ModelSelectorStyle) => void,
] {
  const [style, setStyleState] = useState<ModelSelectorStyle>('dropdown');

  useEffect(() => {
    const sync = () => {
      setStyleState(getModelSelectorStyle());
    };
    sync();
    window.addEventListener('client-config-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('client-config-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updateStyle = (next: ModelSelectorStyle) => {
    setModelSelectorStyle(next);
    setStyleState(next);
  };

  return [style, updateStyle];
}

export const ModelUsageSummaryBanner = ({
  usageSummary,
  compact = false,
}: {
  usageSummary: UsageSummaryData | null;
  compact?: boolean;
}) => {
  const { t } = useTranslation();

  if (!usageSummary) return null;

  const bars: Array<{
    key: string;
    label: string;
    used: number;
    limit: number;
  }> = [];

  if (isNumericLimit(usageSummary.tokenLimit5h)) {
    bars.push({
      key: '5h',
      label: t('modelUsage.usage5h') || '5h Usage',
      used: usageSummary.tokensLast5h,
      limit: usageSummary.tokenLimit5h,
    });
  }
  if (isNumericLimit(usageSummary.tokenLimitPerDay)) {
    bars.push({
      key: '24h',
      label: t('modelUsage.usageDaily') || 'Daily Usage',
      used: usageSummary.tokensLast24h,
      limit: usageSummary.tokenLimitPerDay,
    });
  }
  if (isNumericLimit(usageSummary.tokenLimitWeekly)) {
    bars.push({
      key: 'weekly',
      label: t('modelUsage.usageWeekly') || 'Weekly Usage',
      used: usageSummary.tokensWeekly,
      limit: usageSummary.tokenLimitWeekly,
    });
  }
  if (isNumericLimit(usageSummary.tokenLimitPerMonth)) {
    bars.push({
      key: 'monthly',
      label: t('modelUsage.usageMonthly') || 'Monthly Usage',
      used: usageSummary.tokensThisMonth,
      limit: usageSummary.tokenLimitPerMonth,
    });
  }

  if (bars.length === 0) return null;

  return (
    <div
      className={cn(
        'border-b border-light-200 dark:border-dark-200 bg-light-secondary/40 dark:bg-dark-secondary/30',
        compact
          ? 'px-3 py-2 space-y-1.5'
          : 'px-4 py-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3',
      )}
    >
      {bars.map((item) => {
        const pct =
          item.limit === 0
            ? 100
            : Math.min(100, Math.round((item.used / item.limit) * 100));
        const isExceeded =
          usageSummary.limitsEnforced && item.used >= item.limit;
        const isWarn = !isExceeded && pct >= 80;

        return (
          <div key={item.key} className="min-w-0">
            <div className="flex items-center justify-between gap-2 text-[10px] text-black/65 dark:text-stone-400">
              <span className="truncate">{item.label}:</span>
              <span
                className={cn(
                  'font-mono shrink-0',
                  isExceeded
                    ? 'text-red-500 font-semibold'
                    : isWarn
                      ? 'text-amber-500 font-medium'
                      : 'text-black/80 dark:text-stone-200',
                )}
                title={`${item.used.toLocaleString()} / ${item.limit.toLocaleString()}`}
              >
                {compact
                  ? `${item.used.toLocaleString()} / ${item.limit.toLocaleString()}`
                  : `${formatCompactTokens(item.used)} / ${formatCompactTokens(item.limit)}`}
              </span>
            </div>
            <div className="w-full h-1 bg-stone-300 dark:bg-stone-700/60 rounded-full overflow-hidden mt-1">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  isExceeded
                    ? 'bg-red-500'
                    : isWarn
                      ? 'bg-amber-500'
                      : 'bg-[#b8864d]',
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const ModelLimitBadges = ({
  modelKey,
  usageSummary,
  variant = 'compact',
}: {
  modelKey: string;
  usageSummary: UsageSummaryData | null;
  variant?: 'compact' | 'card';
}) => {
  const { t } = useTranslation();

  const metrics = useMemo(
    () =>
      buildModelQuotaMetrics(modelKey, usageSummary, {
        limit5h: t('modelUsage.short5h') || '5h',
        limitDaily: t('modelUsage.shortDaily') || '24h',
        limitWeekly: t('modelUsage.shortWeekly') || '7d',
        limitPerReq: t('modelUsage.shortPerReq') || 'Max/req',
      }),
    [modelKey, usageSummary, t],
  );

  if (metrics.length === 0) return null;

  const anyExceeded = metrics.some((m) => m.exceeded);

  if (variant === 'compact') {
    return (
      <div className="flex flex-wrap items-center gap-1 mt-1">
        {metrics.map((m) => (
          <span
            key={m.id}
            title={
              m.used !== undefined
                ? `${m.label}: ${m.used.toLocaleString()} / ${m.limit.toLocaleString()} ${t('modelUsage.tokensUsed') || 'tokens used'}`
                : `${m.label}: ${m.limit.toLocaleString()}`
            }
            className={cn(
              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono border leading-none',
              m.exceeded
                ? 'bg-red-500/15 text-red-500 border-red-500/30'
                : m.warning
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                  : 'bg-[#b8864d]/10 text-[#8a5d2b] dark:text-[#f3d5ab] border-[#b8864d]/25',
            )}
          >
            <span>{m.label}:</span>
            <span>
              {m.used !== undefined
                ? `${formatCompactTokens(m.used)}/${formatCompactTokens(m.limit)}`
                : formatCompactTokens(m.limit)}
            </span>
          </span>
        ))}
        {anyExceeded && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-red-500/15 text-red-500 border border-red-500/30 leading-none">
            <ShieldAlert size={9} />
            {t('modelUsage.limitReached') || 'Limit reached'}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2.5 pt-2 border-t border-light-200/70 dark:border-dark-200/70 space-y-1.5 w-full">
      {metrics.map((m) => {
        const pct =
          m.used === undefined
            ? 0
            : m.limit === 0
              ? 100
              : Math.min(100, Math.round((m.used / m.limit) * 100));

        return (
          <div key={m.id} className="space-y-0.5">
            <div className="flex items-center justify-between text-[10px] gap-2">
              <span className="inline-flex items-center gap-1 text-black/60 dark:text-stone-400">
                <Gauge size={10} className="shrink-0 opacity-75" />
                <span>{m.label}</span>
              </span>
              <span
                className={cn(
                  'font-mono',
                  m.exceeded
                    ? 'text-red-500 font-semibold'
                    : m.warning
                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                      : 'text-black/80 dark:text-stone-200',
                )}
                title={
                  m.used !== undefined
                    ? `${m.used.toLocaleString()} / ${m.limit.toLocaleString()}`
                    : m.limit.toLocaleString()
                }
              >
                {m.used !== undefined
                  ? `${formatCompactTokens(m.used)} / ${formatCompactTokens(m.limit)}`
                  : formatCompactTokens(m.limit)}
              </span>
            </div>
            {m.used !== undefined && (
              <div className="w-full h-1 bg-stone-200 dark:bg-stone-700/60 rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300',
                    m.exceeded
                      ? 'bg-red-500'
                      : m.warning
                        ? 'bg-amber-500'
                        : 'bg-[#b8864d]',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
      {anyExceeded && (
        <div className="flex items-center gap-1 text-[10px] font-medium text-red-500 pt-0.5">
          <AlertTriangle size={11} className="shrink-0" />
          <span>{t('modelUsage.limitReached') || 'Limit reached'}</span>
        </div>
      )}
    </div>
  );
};

interface ModelPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: MinimalProvider[];
  isLoading: boolean;
  selectedProviderId?: string;
  selectedModelKey?: string;
  onSelectModel: (providerId: string, modelKey: string) => void;
  usageSummary: UsageSummaryData | null;
  onSwitchToDropdown?: () => void;
  title?: string;
}

export const ModelPickerModal = ({
  isOpen,
  onClose,
  providers,
  isLoading,
  selectedProviderId,
  selectedModelKey,
  onSelectModel,
  usageSummary,
  onSwitchToDropdown,
  title,
}: ModelPickerModalProps) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeProviderTab, setActiveProviderTab] = useState<string>('all');
  const [onlyLimited, setOnlyLimited] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setActiveProviderTab('all');
      setOnlyLimited(false);
    }
  }, [isOpen]);

  const validProviders = useMemo(
    () => filterProviders(providers, ''),
    [providers],
  );

  const orderedProviders = useMemo(
    () => orderProvidersBySelected(validProviders, selectedProviderId),
    [validProviders, selectedProviderId],
  );

  const hasAnyModelLimits = useMemo(() => {
    if (!usageSummary?.effectiveModelLimits) return false;
    return orderedProviders.some((p) =>
      p.chatModels.some((m) =>
        Boolean(usageSummary.effectiveModelLimits[m.key]),
      ),
    );
  }, [orderedProviders, usageSummary]);

  const totalModelsCount = useMemo(
    () => orderedProviders.reduce((acc, p) => acc + p.chatModels.length, 0),
    [orderedProviders],
  );

  const filteredProviders = useMemo(
    () =>
      filterProviders(orderedProviders, searchQuery, {
        providerId: activeProviderTab,
        onlyLimited,
        effectiveModelLimits: usageSummary?.effectiveModelLimits,
      }),
    [
      orderedProviders,
      activeProviderTab,
      onlyLimited,
      searchQuery,
      usageSummary,
    ],
  );

  const handleSelect = (providerId: string, modelKey: string) => {
    onSelectModel(providerId, modelKey);
    onClose();
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog
        as="div"
        className="relative z-[90]"
        initialFocus={searchInputRef}
        onClose={onClose}
      >
        <TransitionChild
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <DialogBackdrop className="fixed inset-0 bg-black/65 backdrop-blur-sm" />
        </TransitionChild>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-3 sm:p-5">
            <TransitionChild
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95 translate-y-2"
              enterTo="opacity-100 scale-100 translate-y-0"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100 translate-y-0"
              leaveTo="opacity-0 scale-95 translate-y-2"
            >
              <DialogPanel className="w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden rounded-2xl bg-light-primary dark:bg-dark-primary border border-light-200 dark:border-dark-200 shadow-2xl text-left">
                {/* Modal Header */}
                <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-light-200 dark:border-dark-200 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-bronze-500/15 text-bronze-500 border border-bronze-500/25 shrink-0">
                      <Cpu size={18} />
                    </div>
                    <div className="min-w-0">
                      <DialogTitle className="text-sm sm:text-base font-semibold text-black dark:text-white truncate">
                        {title || t('chat.selectModel') || 'Select model'}
                      </DialogTitle>
                      {selectedModelKey && (
                        <p className="text-[11px] text-black/55 dark:text-white/55 truncate">
                          {t('chat.currentModel') || 'Current model'}:{' '}
                          <span className="font-mono text-black/80 dark:text-white/80">
                            {selectedModelKey}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onSwitchToDropdown && (
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchToDropdown();
                          onClose();
                        }}
                        title={
                          t('settings.switchToListView') ||
                          'Switch to compact list view'
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-light-200 dark:border-dark-200 bg-light-secondary/70 dark:bg-dark-secondary/70 text-black/70 dark:text-white/70 hover:text-black dark:hover:text-white hover:bg-light-200 dark:hover:bg-dark-200 transition"
                      >
                        <List size={14} />
                        <span className="hidden sm:inline">
                          {t('settings.modelSelectorBadgeCompact') || 'List'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('common.close') || 'Close'}
                      className="p-1.5 rounded-lg text-black/50 dark:text-white/50 hover:text-black dark:hover:text-white hover:bg-light-secondary dark:hover:bg-dark-secondary transition"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {/* General Usage Summary Banner */}
                <ModelUsageSummaryBanner
                  usageSummary={usageSummary}
                  compact={false}
                />

                {/* Search & Provider Filter Bar */}
                <div className="px-4 sm:px-5 py-3 border-b border-light-200 dark:border-dark-200 space-y-2.5 shrink-0 bg-light-primary/95 dark:bg-dark-primary/95">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-white/40"
                      />
                      <input
                        ref={searchInputRef}
                        type="text"
                        placeholder={
                          t('chat.searchModels') || 'Search models...'
                        }
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-8 py-2 bg-light-secondary dark:bg-dark-secondary rounded-xl text-xs sm:text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 border border-light-200 dark:border-dark-200 focus:outline-none focus:border-bronze-500 transition"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label={t('common.clear') || 'Clear'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-black/40 dark:text-white/40 hover:text-black dark:hover:text-white"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    {hasAnyModelLimits && (
                      <button
                        type="button"
                        onClick={() => setOnlyLimited((prev) => !prev)}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition shrink-0',
                          onlyLimited
                            ? 'bg-bronze-500/15 text-bronze-600 dark:text-[#f3d5ab] border-bronze-500/40'
                            : 'bg-light-secondary dark:bg-dark-secondary text-black/70 dark:text-white/70 border-light-200 dark:border-dark-200 hover:text-black dark:hover:text-white',
                        )}
                      >
                        <Gauge size={14} />
                        <span>
                          {t('modelUsage.filterWithLimits') || 'With limits'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Provider Tabs */}
                  {orderedProviders.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <button
                        type="button"
                        onClick={() => setActiveProviderTab('all')}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition border',
                          activeProviderTab === 'all'
                            ? 'bg-bronze-500 text-white border-bronze-500 shadow-sm'
                            : 'bg-light-secondary/70 dark:bg-dark-secondary/70 text-black/70 dark:text-white/70 border-light-200 dark:border-dark-200 hover:bg-light-200 dark:hover:bg-dark-200',
                        )}
                      >
                        {t('common.all') || 'All'} ({totalModelsCount})
                      </button>
                      {orderedProviders.map((provider) => (
                        <button
                          key={provider.id}
                          type="button"
                          onClick={() => setActiveProviderTab(provider.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition border',
                            activeProviderTab === provider.id
                              ? 'bg-bronze-500 text-white border-bronze-500 shadow-sm'
                              : 'bg-light-secondary/70 dark:bg-dark-secondary/70 text-black/70 dark:text-white/70 border-light-200 dark:border-dark-200 hover:bg-light-200 dark:hover:bg-dark-200',
                          )}
                        >
                          {provider.name} ({provider.chatModels.length})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Scrollable Models Grid */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
                  {isLoading ? (
                    <div className="flex items-center justify-center py-20">
                      <Loader2
                        size={28}
                        className="animate-spin text-black/40 dark:text-white/40"
                      />
                    </div>
                  ) : filteredProviders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                      <LayoutGrid
                        size={28}
                        className="text-black/30 dark:text-white/30"
                      />
                      <p className="text-sm text-black/60 dark:text-white/60">
                        {searchQuery ||
                        onlyLimited ||
                        activeProviderTab !== 'all'
                          ? t('chat.noModelsFound')
                          : t('chat.noChatModelsConfigured')}
                      </p>
                      {(searchQuery ||
                        onlyLimited ||
                        activeProviderTab !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setOnlyLimited(false);
                            setActiveProviderTab('all');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-light-secondary dark:bg-dark-secondary border border-light-200 dark:border-dark-200 text-black/80 dark:text-white/80 hover:bg-light-200 dark:hover:bg-dark-200 transition"
                        >
                          {t('common.resetFilters') || 'Reset filters'}
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredProviders.map((provider) => (
                      <section key={provider.id} className="space-y-2.5">
                        <div className="flex items-center justify-between border-b border-light-200/70 dark:border-dark-200/70 pb-1.5">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-black/55 dark:text-white/55">
                            {provider.name}
                          </h3>
                          <span className="text-[11px] text-black/45 dark:text-white/45 font-mono">
                            {provider.chatModels.length}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {provider.chatModels.map((model) => {
                            const isSelected =
                              selectedProviderId === provider.id &&
                              selectedModelKey === model.key;
                            const displayName = model.name || model.key;
                            const showKeyLine =
                              Boolean(model.name) && model.name !== model.key;

                            return (
                              <button
                                key={`${provider.id}:${model.key}`}
                                type="button"
                                onClick={() =>
                                  handleSelect(provider.id, model.key)
                                }
                                title={
                                  showKeyLine
                                    ? `${displayName} (${model.key})`
                                    : displayName
                                }
                                className={cn(
                                  'group flex flex-col justify-between text-left p-3 rounded-xl border transition-all duration-150 min-w-0',
                                  isSelected
                                    ? 'border-bronze-500 ring-1 ring-bronze-500/40 bg-light-secondary dark:bg-dark-secondary shadow-sm'
                                    : 'border-light-200 dark:border-dark-200 bg-light-secondary/35 dark:bg-dark-secondary/30 hover:bg-light-secondary dark:hover:bg-dark-secondary hover:border-light-300 dark:hover:border-dark-300',
                                )}
                              >
                                <div className="flex items-start justify-between gap-2 w-full min-w-0">
                                  <div className="flex items-start gap-2 min-w-0 flex-1">
                                    <Cpu
                                      size={15}
                                      className={cn(
                                        'shrink-0 mt-0.5',
                                        isSelected
                                          ? 'text-sky-500'
                                          : 'text-black/45 dark:text-white/45 group-hover:text-black/70 dark:group-hover:text-white/70',
                                      )}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={cn(
                                          'text-xs sm:text-[13px] font-medium truncate',
                                          isSelected
                                            ? 'text-sky-500'
                                            : 'text-black/85 dark:text-white/85 group-hover:text-black dark:group-hover:text-white',
                                        )}
                                      >
                                        {displayName}
                                      </p>
                                      {showKeyLine && (
                                        <p className="text-[10px] font-mono text-black/45 dark:text-white/45 truncate mt-0.5">
                                          {model.key}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {isSelected && (
                                    <span className="flex items-center justify-center w-4 h-4 rounded-full bg-bronze-500 text-white shrink-0 mt-0.5">
                                      <Check size={10} strokeWidth={3} />
                                    </span>
                                  )}
                                </div>

                                <ModelLimitBadges
                                  modelKey={model.key}
                                  usageSummary={usageSummary}
                                  variant="card"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    ))
                  )}
                </div>
              </DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
};
