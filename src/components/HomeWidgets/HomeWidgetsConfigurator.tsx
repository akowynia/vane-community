'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudSun,
  Loader2,
  MapPin,
  MessageSquare,
  Newspaper,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Switch } from '@headlessui/react';
import { useTranslation } from '@/lib/i18n';
import { DISCOVER_COUNTRIES, DISCOVER_TOPICS } from '@/lib/discover/catalog';
import {
  ClockWidgetSettings,
  DEFAULT_QUICK_PROMPTS,
  getDefaultHomeWidgetsConfig,
  HomeWidgetConfigItem,
  HomeWidgetsLayoutConfig,
  HomeWidgetType,
  HomeWidgetVariant,
  isValidTimezone,
  loadHomeWidgetsConfig,
  MarketsWidgetSettings,
  NewsWidgetSettings,
  QuickPromptsWidgetSettings,
  RecentChatsWidgetSettings,
  saveHomeWidgetsConfig,
  WeatherWidgetSettings,
  WIDGET_VARIANTS,
} from '@/lib/widgets/homeWidgets';
import { toast } from 'sonner';

interface HomeWidgetsConfiguratorProps {
  initialFocusWidget?: HomeWidgetType | null;
  compactHeader?: boolean;
}

const WIDGET_META: Record<
  HomeWidgetType,
  {
    icon: React.ComponentType<any>;
    titleKey: string;
    descKey: string;
  }
> = {
  weather: {
    icon: CloudSun,
    titleKey: 'widgets.weatherTitle',
    descKey: 'widgets.weatherDesc',
  },
  news: {
    icon: Newspaper,
    titleKey: 'widgets.newsTitle',
    descKey: 'widgets.newsDesc',
  },
  clock: {
    icon: Clock,
    titleKey: 'widgets.clockTitle',
    descKey: 'widgets.clockDesc',
  },
  'quick-prompts': {
    icon: Sparkles,
    titleKey: 'widgets.quickPromptsTitle',
    descKey: 'widgets.quickPromptsDesc',
  },
  markets: {
    icon: TrendingUp,
    titleKey: 'widgets.marketsTitle',
    descKey: 'widgets.marketsDesc',
  },
  'recent-chats': {
    icon: MessageSquare,
    titleKey: 'widgets.recentChatsTitle',
    descKey: 'widgets.recentChatsDesc',
  },
};

const VARIANT_LABEL_KEYS: Record<string, string> = {
  compact: 'widgets.variantCompact',
  extended: 'widgets.variantExtended',
  minimal: 'widgets.variantMinimal',
  featured: 'widgets.variantFeatured',
  headlines: 'widgets.variantHeadlines',
  digital: 'widgets.variantDigital',
  world: 'widgets.variantWorld',
  cards: 'widgets.variantCards',
  pills: 'widgets.variantPills',
  list: 'widgets.variantList',
  highlight: 'widgets.variantHighlight',
};

const PRESET_TIMEZONES = [
  'UTC',
  'Europe/Warsaw',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Tokyo',
];

const PRESET_SYMBOLS = [
  'BTC-USD',
  'EURPLN=X',
  'USDPLN=X',
  '^GSPC',
  'NVDA',
  'AAPL',
];

const HomeWidgetsConfigurator: React.FC<HomeWidgetsConfiguratorProps> = ({
  initialFocusWidget = null,
  compactHeader = false,
}) => {
  const { t } = useTranslation();
  const [config, setConfig] = useState<HomeWidgetsLayoutConfig>(() =>
    loadHomeWidgetsConfig(),
  );
  const [expandedType, setExpandedType] = useState<HomeWidgetType | null>(
    initialFocusWidget,
  );

  // Local transient input states for sub-settings
  const [cityQuery, setCityQuery] = useState('');
  const [citySearching, setCitySearching] = useState(false);
  const [cityResults, setCityResults] = useState<
    Array<{
      name: string;
      admin1: string;
      country: string;
      latitude: number;
      longitude: number;
    }>
  >([]);
  const [newTimezone, setNewTimezone] = useState('');
  const [newSymbol, setNewSymbol] = useState('');
  const [newPromptLabel, setNewPromptLabel] = useState('');
  const [newPromptText, setNewPromptText] = useState('');

  useEffect(() => {
    setExpandedType(initialFocusWidget);
  }, [initialFocusWidget]);

  useEffect(() => {
    const syncFromStorage = () => {
      setConfig(loadHomeWidgetsConfig());
    };
    window.addEventListener('client-config-changed', syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener('client-config-changed', syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const updateConfig = (next: HomeWidgetsLayoutConfig) => {
    setConfig(next);
    saveHomeWidgetsConfig(next);
  };

  const updateItem = <T extends HomeWidgetType>(
    type: T,
    updater: (item: HomeWidgetConfigItem<T>) => HomeWidgetConfigItem<T>,
  ) => {
    const nextItems = config.items.map((item) =>
      item.type === type ? updater(item as HomeWidgetConfigItem<T>) : item,
    );
    updateConfig({ ...config, items: nextItems });
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= config.items.length) return;
    const nextItems = [...config.items];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(target, 0, moved);
    updateConfig({ ...config, items: nextItems });
  };

  const handleSearchCity = async () => {
    const q = cityQuery.trim();
    if (q.length < 2) return;
    setCitySearching(true);
    try {
      const res = await fetch(`/api/weather?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Search failed');
      const data = await res.json();
      setCityResults(Array.isArray(data?.results) ? data.results : []);
    } catch {
      toast.error(
        t('widgets.citySearchError') || 'Failed to search locations.',
      );
      setCityResults([]);
    } finally {
      setCitySearching(false);
    }
  };

  const handleAddSymbol = (rawSym: string, current: string[]) => {
    const sym = rawSym.trim().toUpperCase();
    if (!/^[A-Z0-9.=^/-]{1,15}$/.test(sym)) {
      toast.error(
        t('widgets.invalidSymbol') || 'Invalid ticker symbol format.',
      );
      return;
    }
    if (current.includes(sym) || current.length >= 6) return;
    updateItem('markets', (item) => ({
      ...item,
      settings: { symbols: [...current, sym] },
    }));
    setNewSymbol('');
  };

  const handleAddTimezone = (rawTz: string, current: string[]) => {
    const tz = rawTz.trim();
    if (!isValidTimezone(tz)) {
      toast.error(
        t('widgets.invalidTimezone') || 'Invalid IANA timezone (e.g. UTC).',
      );
      return;
    }
    if (current.includes(tz) || current.length >= 4) return;
    updateItem('clock', (item) => ({
      ...item,
      settings: { ...item.settings, timezones: [...current, tz] },
    }));
    setNewTimezone('');
  };

  return (
    <section
      className={
        compactHeader
          ? 'space-y-4'
          : 'rounded-xl border border-light-200 bg-light-primary/80 p-4 lg:p-6 transition-colors dark:border-dark-200 dark:bg-dark-primary/80 space-y-4'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {!compactHeader && (
          <div>
            <h4 className="text-sm text-black dark:text-white font-medium">
              {t('widgets.managerTitle') || 'Home Screen Widgets'}
            </h4>
            <p className="text-[11px] lg:text-xs text-black/50 dark:text-white/50">
              {t('widgets.managerDesc') ||
                'Enable, reorder, switch visual variants, and customize each widget.'}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-light-200 dark:border-dark-300 bg-light-secondary/60 dark:bg-dark-200/50 p-0.5 text-xs">
            <span className="px-2 text-[11px] text-black/55 dark:text-white/55">
              {t('widgets.columnsLabel') || 'Columns'}:
            </span>
            {([1, 2, 3] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => updateConfig({ ...config, columns: col })}
                className={`px-2 py-1 rounded-md text-xs font-medium transition ${
                  config.columns === col
                    ? 'bg-bronze-500 text-white shadow-sm'
                    : 'text-black/70 dark:text-white/70 hover:bg-light-200 dark:hover:bg-dark-200'
                }`}
              >
                {col}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const reset = getDefaultHomeWidgetsConfig(true, true);
              updateConfig(reset);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-dark-300 text-xs text-black/70 dark:text-white/70 hover:bg-light-200/70 dark:hover:bg-dark-200 transition"
          >
            <RotateCcw size={12} />
            <span>{t('widgets.resetDefaults') || 'Reset'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {config.items.map((item, idx) => {
          const meta = WIDGET_META[item.type];
          const Icon = meta.icon;
          const variants = WIDGET_VARIANTS[item.type];
          const isExpanded = expandedType === item.type;

          return (
            <div
              key={item.type}
              className="rounded-xl border border-light-200 dark:border-dark-300 bg-light-secondary/40 dark:bg-dark-secondary/60 p-3 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-lg bg-light-200/70 dark:bg-dark-200 text-bronze-500 shrink-0">
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-black dark:text-white truncate">
                      {t(meta.titleKey as any) || item.type}
                    </div>
                    <div className="text-[11px] text-black/55 dark:text-white/55 truncate">
                      {t(meta.descKey as any) || ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    disabled={idx === 0}
                    title={t('widgets.moveUp') || 'Move up'}
                    className="p-1.5 rounded-lg border border-light-200 dark:border-dark-300 text-black/60 dark:text-white/60 hover:bg-light-200 dark:hover:bg-dark-200 disabled:opacity-30 transition"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    disabled={idx === config.items.length - 1}
                    title={t('widgets.moveDown') || 'Move down'}
                    className="p-1.5 rounded-lg border border-light-200 dark:border-dark-300 text-black/60 dark:text-white/60 hover:bg-light-200 dark:hover:bg-dark-200 disabled:opacity-30 transition"
                  >
                    <ArrowDown size={12} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedType(isExpanded ? null : item.type)
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-light-200 dark:border-dark-300 text-[11px] font-medium text-black/75 dark:text-white/75 hover:bg-light-200 dark:hover:bg-dark-200 transition"
                  >
                    <span>{t('widgets.configure') || 'Configure'}</span>
                    {isExpanded ? (
                      <ChevronUp size={12} />
                    ) : (
                      <ChevronDown size={12} />
                    )}
                  </button>

                  <Switch
                    checked={item.enabled}
                    onChange={(checked) =>
                      updateItem(item.type, (prev) => ({
                        ...prev,
                        enabled: checked,
                      }))
                    }
                    className="group relative flex h-5 w-10 shrink-0 cursor-pointer rounded-full bg-light-200 dark:bg-white/10 p-0.5 duration-200 ease-in-out focus:outline-none transition-colors data-[checked]:bg-bronze-500"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none inline-block size-4 translate-x-0 rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out group-data-[checked]:translate-x-5"
                    />
                  </Switch>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-200/60 dark:border-dark-300/60">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wider text-black/45 dark:text-white/45 font-semibold mr-1">
                    {t('widgets.variantLabel') || 'Variant'}:
                  </span>
                  {variants.map((v) => {
                    const active = item.variant === v;
                    const labelKey = VARIANT_LABEL_KEYS[v];
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          updateItem(item.type, (prev) => ({
                            ...prev,
                            variant: v as HomeWidgetVariant,
                          }))
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                          active
                            ? 'bg-bronze-500 text-white'
                            : 'bg-light-200/60 dark:bg-dark-200/70 text-black/70 dark:text-white/70 hover:bg-light-200 dark:hover:bg-dark-200'
                        }`}
                      >
                        {labelKey ? t(labelKey as any) || v : v}
                      </button>
                    );
                  })}
                </div>

                {config.columns > 1 && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] uppercase tracking-wider text-black/45 dark:text-white/45 font-semibold mr-1">
                      {t('widgets.widthLabel') || 'Width'}:
                    </span>
                    {([1, 2] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() =>
                          updateItem(item.type, (prev) => ({
                            ...prev,
                            span: sp,
                          }))
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                          item.span === sp
                            ? 'bg-bronze-500 text-white'
                            : 'bg-light-200/60 dark:bg-dark-200/70 text-black/70 dark:text-white/70 hover:bg-light-200 dark:hover:bg-dark-200'
                        }`}
                      >
                        {sp === 1
                          ? t('widgets.widthSingle') || '1 col'
                          : t('widgets.widthWide') || '2 cols'}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-light-200/70 dark:border-dark-300/70 space-y-3 text-xs">
                  {item.type === 'weather' && (
                    <WeatherSettingsEditor
                      settings={item.settings as WeatherWidgetSettings}
                      cityQuery={cityQuery}
                      setCityQuery={setCityQuery}
                      citySearching={citySearching}
                      cityResults={cityResults}
                      onSearchCity={handleSearchCity}
                      onUpdate={(next) => {
                        setCityResults([]);
                        updateItem('weather', (prev) => ({
                          ...prev,
                          settings: next,
                        }));
                      }}
                    />
                  )}

                  {item.type === 'news' && (
                    <NewsSettingsEditor
                      settings={item.settings as NewsWidgetSettings}
                      onUpdate={(next) =>
                        updateItem('news', (prev) => ({
                          ...prev,
                          settings: next,
                        }))
                      }
                    />
                  )}

                  {item.type === 'clock' && (
                    <ClockSettingsEditor
                      settings={item.settings as ClockWidgetSettings}
                      newTimezone={newTimezone}
                      setNewTimezone={setNewTimezone}
                      onAddTimezone={handleAddTimezone}
                      onUpdate={(next) =>
                        updateItem('clock', (prev) => ({
                          ...prev,
                          settings: next,
                        }))
                      }
                    />
                  )}

                  {item.type === 'quick-prompts' && (
                    <QuickPromptsSettingsEditor
                      settings={item.settings as QuickPromptsWidgetSettings}
                      newLabel={newPromptLabel}
                      setNewLabel={setNewPromptLabel}
                      newText={newPromptText}
                      setNewText={setNewPromptText}
                      onUpdate={(next) =>
                        updateItem('quick-prompts', (prev) => ({
                          ...prev,
                          settings: next,
                        }))
                      }
                    />
                  )}

                  {item.type === 'markets' && (
                    <MarketsSettingsEditor
                      settings={item.settings as MarketsWidgetSettings}
                      newSymbol={newSymbol}
                      setNewSymbol={setNewSymbol}
                      onAddSymbol={handleAddSymbol}
                      onUpdate={(next) =>
                        updateItem('markets', (prev) => ({
                          ...prev,
                          settings: next,
                        }))
                      }
                    />
                  )}

                  {item.type === 'recent-chats' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-black/75 dark:text-white/75">
                        {t('widgets.recentChatsCount') ||
                          'Conversations to display'}
                      </span>
                      <div className="flex items-center gap-1">
                        {[2, 3, 4].map((count) => {
                          const s = item.settings as RecentChatsWidgetSettings;
                          return (
                            <button
                              key={count}
                              type="button"
                              onClick={() =>
                                updateItem('recent-chats', (prev) => ({
                                  ...prev,
                                  settings: { limit: count },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                                s.limit === count
                                  ? 'bg-bronze-500 text-white'
                                  : 'bg-light-200/70 dark:bg-dark-200 text-black/75 dark:text-white/75'
                              }`}
                            >
                              {count}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

const WeatherSettingsEditor = ({
  settings,
  cityQuery,
  setCityQuery,
  citySearching,
  cityResults,
  onSearchCity,
  onUpdate,
}: {
  settings: WeatherWidgetSettings;
  cityQuery: string;
  setCityQuery: (q: string) => void;
  citySearching: boolean;
  cityResults: Array<{
    name: string;
    admin1: string;
    country: string;
    latitude: number;
    longitude: number;
  }>;
  onSearchCity: () => void;
  onUpdate: (next: WeatherWidgetSettings) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-black/75 dark:text-white/75">
          {t('widgets.weatherLocationMode') || 'Location source'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdate({ ...settings, locationMode: 'auto' })}
            className={`px-2.5 py-1 rounded-md font-medium transition ${
              settings.locationMode === 'auto'
                ? 'bg-bronze-500 text-white'
                : 'bg-light-200/70 dark:bg-dark-200 text-black/75 dark:text-white/75'
            }`}
          >
            {t('widgets.locationAuto') || 'Auto (Browser/IP)'}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdate({
                ...settings,
                locationMode: 'manual',
              })
            }
            className={`px-2.5 py-1 rounded-md font-medium transition ${
              settings.locationMode === 'manual'
                ? 'bg-bronze-500 text-white'
                : 'bg-light-200/70 dark:bg-dark-200 text-black/75 dark:text-white/75'
            }`}
          >
            {t('widgets.locationManual') || 'Custom city'}
          </button>
        </div>
      </div>

      {settings.locationMode === 'manual' && (
        <div className="space-y-2">
          {settings.cityName && settings.lat !== null && (
            <div className="flex items-center gap-1.5 text-[11px] text-bronze-500 font-medium">
              <MapPin size={12} />
              <span>
                {t('widgets.selectedCity') || 'Selected'}: {settings.cityName}
              </span>
            </div>
          )}
          <div className="flex gap-1.5">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSearchCity();
                }
              }}
              placeholder={
                t('widgets.citySearchPlaceholder') || 'Search city name...'
              }
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none focus:border-bronze-500"
            />
            <button
              type="button"
              onClick={onSearchCity}
              disabled={citySearching || cityQuery.trim().length < 2}
              className="px-2.5 py-1.5 rounded-lg bg-bronze-500 text-white text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1"
            >
              {citySearching ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Search size={12} />
              )}
              <span>{t('widgets.searchCity') || 'Search'}</span>
            </button>
          </div>
          {cityResults.length > 0 && (
            <div className="rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary divide-y divide-light-200/60 dark:divide-dark-300/60">
              {cityResults.map((r, i) => (
                <button
                  key={`${r.name}-${r.latitude}-${i}`}
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...settings,
                      locationMode: 'manual',
                      cityName: r.name,
                      lat: r.latitude,
                      lng: r.longitude,
                    })
                  }
                  className="w-full text-left px-2.5 py-1.5 hover:bg-light-200/60 dark:hover:bg-dark-200/60 flex items-center justify-between"
                >
                  <span className="font-medium text-black dark:text-white">
                    {r.name}
                    {r.admin1 ? `, ${r.admin1}` : ''}
                  </span>
                  <span className="text-[11px] text-black/50 dark:text-white/50">
                    {r.country}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-black/75 dark:text-white/75">
          {t('widgets.weatherUnitOverride') || 'Units'}
        </span>
        <div className="flex items-center gap-1">
          {(['auto', 'Metric', 'Imperial'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => onUpdate({ ...settings, unit })}
              className={`px-2 py-1 rounded-md font-medium transition ${
                settings.unit === unit
                  ? 'bg-bronze-500 text-white'
                  : 'bg-light-200/70 dark:bg-dark-200 text-black/75 dark:text-white/75'
              }`}
            >
              {unit === 'auto'
                ? t('widgets.unitAuto') || 'App default'
                : unit === 'Metric'
                  ? t('settings.metric')
                  : t('settings.imperial')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const TOPIC_LABEL_KEYS: Record<string, string> = {
  all: 'discover.allTopics',
  world: 'discover.world',
  tech: 'discover.techScience',
  finance: 'discover.finance',
  science: 'discover.science',
  culture: 'discover.artCulture',
  sports: 'discover.sports',
  entertainment: 'discover.entertainment',
};

const NewsSettingsEditor = ({
  settings,
  onUpdate,
}: {
  settings: NewsWidgetSettings;
  onUpdate: (next: NewsWidgetSettings) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-[11px] text-black/60 dark:text-white/60 mb-1">
          {t('widgets.newsCountry') || 'Region / Country'}
        </label>
        <select
          value={settings.country}
          onChange={(e) =>
            onUpdate({ ...settings, country: e.target.value as any })
          }
          className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none"
        >
          <option value="auto">
            {t('widgets.newsAutoCountry') || 'Discover preference'}
          </option>
          {DISCOVER_COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {t(c.nameKey as any) || c.code}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[11px] text-black/60 dark:text-white/60 mb-1">
          {t('widgets.newsTopic') || 'Topic'}
        </label>
        <select
          value={settings.topic}
          onChange={(e) =>
            onUpdate({ ...settings, topic: e.target.value as any })
          }
          className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none"
        >
          {DISCOVER_TOPICS.map((topic) => (
            <option key={topic} value={topic}>
              {t((TOPIC_LABEL_KEYS[topic] || 'discover.allTopics') as any) ||
                topic}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

const ClockSettingsEditor = ({
  settings,
  newTimezone,
  setNewTimezone,
  onAddTimezone,
  onUpdate,
}: {
  settings: ClockWidgetSettings;
  newTimezone: string;
  setNewTimezone: (tz: string) => void;
  onAddTimezone: (tz: string, current: string[]) => void;
  onUpdate: (next: ClockWidgetSettings) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 cursor-pointer text-black/80 dark:text-white/80">
          <input
            type="checkbox"
            checked={settings.hour12}
            onChange={(e) =>
              onUpdate({ ...settings, hour12: e.target.checked })
            }
            className="rounded border-light-300 dark:border-dark-300 text-bronze-500"
          />
          <span>{t('widgets.clockHour12') || '12-hour format'}</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer text-black/80 dark:text-white/80">
          <input
            type="checkbox"
            checked={settings.showSeconds}
            onChange={(e) =>
              onUpdate({ ...settings, showSeconds: e.target.checked })
            }
            className="rounded border-light-300 dark:border-dark-300 text-bronze-500"
          />
          <span>{t('widgets.clockShowSeconds') || 'Show seconds'}</span>
        </label>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] text-black/60 dark:text-white/60">
          {t('widgets.clockTimezones') || 'World clocks (up to 4)'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {settings.timezones.map((tz) => (
            <span
              key={tz}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-200/70 dark:bg-dark-200 text-black/80 dark:text-white/80"
            >
              <span>{tz}</span>
              {settings.timezones.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...settings,
                      timezones: settings.timezones.filter(
                        (item) => item !== tz,
                      ),
                    })
                  }
                  className="text-black/45 dark:text-white/45 hover:text-red-500"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap gap-1 pt-1">
          {PRESET_TIMEZONES.filter(
            (tz) => !settings.timezones.includes(tz),
          ).map((tz) => (
            <button
              key={tz}
              type="button"
              disabled={settings.timezones.length >= 4}
              onClick={() => onAddTimezone(tz, settings.timezones)}
              className="px-2 py-0.5 rounded border border-light-200 dark:border-dark-300 text-[11px] text-black/65 dark:text-white/65 hover:border-bronze-500 disabled:opacity-40"
            >
              + {tz}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={newTimezone}
            onChange={(e) => setNewTimezone(e.target.value)}
            placeholder="Europe/Berlin"
            className="flex-1 px-2.5 py-1 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none"
          />
          <button
            type="button"
            disabled={!newTimezone.trim() || settings.timezones.length >= 4}
            onClick={() => onAddTimezone(newTimezone, settings.timezones)}
            className="px-2.5 py-1 rounded-lg bg-bronze-500 text-white font-medium disabled:opacity-40"
          >
            <Plus size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};

const QuickPromptsSettingsEditor = ({
  settings,
  newLabel,
  setNewLabel,
  newText,
  setNewText,
  onUpdate,
}: {
  settings: QuickPromptsWidgetSettings;
  newLabel: string;
  setNewLabel: (val: string) => void;
  newText: string;
  setNewText: (val: string) => void;
  onUpdate: (next: QuickPromptsWidgetSettings) => void;
}) => {
  const { t } = useTranslation();

  const handleAdd = () => {
    const label = newLabel.trim();
    const prompt = newText.trim();
    if (!label || !prompt || settings.items.length >= 6) return;
    onUpdate({
      items: [...settings.items, { id: `custom-${Date.now()}`, label, prompt }],
    });
    setNewLabel('');
    setNewText('');
  };

  return (
    <div className="space-y-2.5">
      <div className="space-y-1.5">
        {settings.items.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-light-primary/70 dark:bg-dark-primary/70 border border-light-200 dark:border-dark-300"
          >
            <div className="min-w-0">
              <div className="font-medium text-black dark:text-white truncate">
                {p.label}
              </div>
              <div className="text-[11px] text-black/55 dark:text-white/55 truncate">
                {p.prompt}
              </div>
            </div>
            {settings.items.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onUpdate({
                    items: settings.items.filter((item) => item.id !== p.id),
                  })
                }
                className="p-1 text-black/45 dark:text-white/45 hover:text-red-500 shrink-0"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        ))}
      </div>

      {settings.items.length < 6 && (
        <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_auto] gap-1.5">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={t('widgets.promptLabelPlaceholder') || 'Label'}
            className="px-2.5 py-1 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none"
          />
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder={t('widgets.promptTextPlaceholder') || 'Prompt text...'}
            className="px-2.5 py-1 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs text-black dark:text-white focus:outline-none"
          />
          <button
            type="button"
            disabled={!newLabel.trim() || !newText.trim()}
            onClick={handleAdd}
            className="px-2.5 py-1 rounded-lg bg-bronze-500 text-white font-medium disabled:opacity-40 inline-flex items-center justify-center"
          >
            <Plus size={13} />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() =>
          onUpdate({
            items: DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item })),
          })
        }
        className="text-[11px] text-bronze-500 hover:underline"
      >
        {t('widgets.restorePromptPresets') || 'Restore default prompts'}
      </button>
    </div>
  );
};

const MarketsSettingsEditor = ({
  settings,
  newSymbol,
  setNewSymbol,
  onAddSymbol,
  onUpdate,
}: {
  settings: MarketsWidgetSettings;
  newSymbol: string;
  setNewSymbol: (val: string) => void;
  onAddSymbol: (sym: string, current: string[]) => void;
  onUpdate: (next: MarketsWidgetSettings) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-2.5">
      <div className="text-[11px] text-black/60 dark:text-white/60">
        {t('widgets.marketsSymbolsLabel') || 'Tracked tickers (up to 6)'}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {settings.symbols.map((sym) => (
          <span
            key={sym}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-200/70 dark:bg-dark-200 text-black/80 dark:text-white/80 font-mono text-[11px]"
          >
            <span>{sym}</span>
            {settings.symbols.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onUpdate({
                    symbols: settings.symbols.filter((item) => item !== sym),
                  })
                }
                className="text-black/45 dark:text-white/45 hover:text-red-500"
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-1">
        {PRESET_SYMBOLS.filter((s) => !settings.symbols.includes(s)).map(
          (sym) => (
            <button
              key={sym}
              type="button"
              disabled={settings.symbols.length >= 6}
              onClick={() => onAddSymbol(sym, settings.symbols)}
              className="px-2 py-0.5 rounded border border-light-200 dark:border-dark-300 text-[11px] font-mono text-black/65 dark:text-white/65 hover:border-bronze-500 disabled:opacity-40"
            >
              + {sym}
            </button>
          ),
        )}
      </div>

      <div className="flex gap-1.5">
        <input
          type="text"
          value={newSymbol}
          onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddSymbol(newSymbol, settings.symbols);
            }
          }}
          placeholder="AAPL, BTC-USD, EURPLN=X"
          className="flex-1 px-2.5 py-1 rounded-lg border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-primary text-xs font-mono text-black dark:text-white focus:outline-none"
        />
        <button
          type="button"
          disabled={!newSymbol.trim() || settings.symbols.length >= 6}
          onClick={() => onAddSymbol(newSymbol, settings.symbols)}
          className="px-2.5 py-1 rounded-lg bg-bronze-500 text-white font-medium disabled:opacity-40"
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
};

export default HomeWidgetsConfigurator;
