'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Compass,
  RefreshCw,
  SlidersHorizontal,
  Search,
  X,
  Globe2,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import { cn, formatTimeDifference } from '@/lib/utils';
import {
  DISCOVER_COUNTRIES,
  DISCOVER_TOPICS,
  getCountryMeta,
  getDefaultCountryForLocale,
  isValidCountryCode,
  isValidTopic,
} from '@/lib/discover/catalog';
import {
  DiscoverArticle,
  DiscoverCategoryTopic,
  DiscoverCountryCode,
  DiscoverCustomSearchItem,
  DiscoverSource,
  DiscoverSourceHealth,
  DiscoverTopic,
} from '@/lib/discover/types';
import ArticleCard from '@/components/Discover/ArticleCard';
import FeaturedArticleCard from '@/components/Discover/FeaturedArticleCard';
import DiscoverSkeleton from '@/components/Discover/DiscoverSkeleton';
import SourcesManagerModal from '@/components/Discover/SourcesManagerModal';
import CustomSearchSection from '@/components/Discover/CustomSearchSection';
import { LoginDialog } from '@/components/Auth/LoginDialog';

const TOPIC_LABEL_KEYS: Record<DiscoverTopic, string> = {
  all: 'discover.allTopics',
  world: 'discover.world',
  tech: 'discover.techScience',
  finance: 'discover.finance',
  science: 'discover.science',
  culture: 'discover.artCulture',
  sports: 'discover.sports',
  entertainment: 'discover.entertainment',
};

type ViewTab = 'overview' | 'searches' | 'feed';

const DiscoverPage = () => {
  const { t, locale } = useTranslation();

  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [activeCountry, setActiveCountry] =
    useState<DiscoverCountryCode>('GLOBAL');
  const [activeTopic, setActiveTopic] = useState<DiscoverTopic>('all');
  const [viewTab, setViewTab] = useState<ViewTab>('overview');
  const [canPersist, setCanPersist] = useState(true);

  const [builtinSources, setBuiltinSources] = useState<DiscoverSource[]>([]);
  const [customSources, setCustomSources] = useState<DiscoverSource[]>([]);
  const [allDisabledSourceIds, setAllDisabledSourceIds] = useState<string[]>(
    [],
  );
  const [sourcesHealth, setSourcesHealth] = useState<DiscoverSourceHealth[]>(
    [],
  );

  const [articles, setArticles] = useState<DiscoverArticle[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshingFeed, setRefreshingFeed] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const [customSearches, setCustomSearches] = useState<
    DiscoverCustomSearchItem[]
  >([]);
  const [loadingSearches, setLoadingSearches] = useState(true);
  const [creatingSearch, setCreatingSearch] = useState(false);
  const [refreshingSearchId, setRefreshingSearchId] = useState<string | null>(
    null,
  );
  const [refreshingAllSearches, setRefreshingAllSearches] = useState(false);

  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [instanceMode, setInstanceMode] = useState<'single' | 'multi'>(
    'single',
  );
  const [hasAdminPassword, setHasAdminPassword] = useState(true);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    username: string;
    role: string;
    displayName?: string | null;
  } | null>(null);

  const feedAbortRef = useRef<AbortController | null>(null);

  const fetchCurrentUser = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user || null);
        if (data.instanceMode) {
          setInstanceMode(data.instanceMode);
        }
        if (typeof data.hasAdminPassword === 'boolean') {
          setHasAdminPassword(data.hasAdminPassword);
        }
      } else {
        setCurrentUser(null);
      }
    } catch {
      setCurrentUser(null);
    }
  }, []);

  const loadPreferences = useCallback(
    async (countryOverride?: DiscoverCountryCode) => {
      try {
        const query = countryOverride
          ? `?country=${encodeURIComponent(countryOverride)}`
          : '';
        const res = await fetch(`/api/discover/preferences${query}`);
        if (!res.ok) return null;
        const data = await res.json();

        setCanPersist(Boolean(data.canPersist));
        setBuiltinSources(
          Array.isArray(data.builtinSources) ? data.builtinSources : [],
        );
        setCustomSources(
          Array.isArray(data.customSources) ? data.customSources : [],
        );
        if (Array.isArray(data.preferences?.disabledSourceIds)) {
          setAllDisabledSourceIds(data.preferences.disabledSourceIds);
        }

        return data;
      } catch (err) {
        console.error('Failed to load discover preferences:', err);
        return null;
      }
    },
    [],
  );

  const loadCustomSearches = useCallback(async () => {
    setLoadingSearches(true);
    try {
      const res = await fetch('/api/discover/searches');
      if (!res.ok) return;
      const data = await res.json();
      setCustomSearches(Array.isArray(data.searches) ? data.searches : []);
      if (typeof data.canPersist === 'boolean') {
        setCanPersist(data.canPersist);
      }
    } catch (err) {
      console.error('Failed to load custom searches:', err);
    } finally {
      setLoadingSearches(false);
    }
  }, []);

  // Initialize user, preferences, and custom searches
  useEffect(() => {
    let active = true;

    const init = async () => {
      await fetchCurrentUser();
      const prefData = await loadPreferences();
      if (!active) return;

      if (!prefData) {
        setPrefsLoaded(false);
        setLoadingFeed(false);
        setLoadingSearches(false);
        return;
      }

      let initialCountry: DiscoverCountryCode = 'GLOBAL';
      let initialTopic: DiscoverTopic = 'all';

      if (prefData?.preferences) {
        if (isValidCountryCode(prefData.preferences.country)) {
          initialCountry = prefData.preferences.country;
        }
        if (isValidTopic(prefData.preferences.defaultTopic)) {
          initialTopic = prefData.preferences.defaultTopic;
        }
      }

      // Auto-select default country matching UI language on very first visit
      if (typeof window !== 'undefined') {
        const initializedFlag = localStorage.getItem(
          'discover_country_initialized',
        );
        if (!initializedFlag && initialCountry === 'GLOBAL') {
          const effectiveLocale = localStorage.getItem('language') || locale;
          const localeDefault = getDefaultCountryForLocale(effectiveLocale);
          if (localeDefault !== 'GLOBAL') {
            initialCountry = localeDefault;
            await loadPreferences(localeDefault);
            if (prefData?.canPersist) {
              fetch('/api/discover/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ country: localeDefault }),
              }).catch(() => undefined);
            }
          }
          localStorage.setItem('discover_country_initialized', '1');
        }
      }

      if (!active) return;
      setActiveCountry(initialCountry);
      setActiveTopic(initialTopic);
      setPrefsLoaded(true);
      if (prefData?.canPersist) {
        void loadCustomSearches();
      } else {
        setCustomSearches([]);
        setLoadingSearches(false);
      }
    };

    void init();

    const handleAuthChanged = () => {
      void init();
    };
    window.addEventListener('auth-changed', handleAuthChanged);

    return () => {
      active = false;
      window.removeEventListener('auth-changed', handleAuthChanged);
    };
  }, [fetchCurrentUser, loadPreferences, loadCustomSearches, locale]);

  useEffect(() => {
    if (!canPersist && viewTab === 'searches') {
      setViewTab('overview');
    }
  }, [canPersist, viewTab]);

  const fetchFeed = useCallback(
    async (
      country: DiscoverCountryCode,
      topic: DiscoverTopic,
      refresh = false,
    ) => {
      if (feedAbortRef.current) {
        feedAbortRef.current.abort();
      }
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (refresh) {
        setRefreshingFeed(true);
      } else {
        setLoadingFeed(true);
      }

      try {
        const url = `/api/discover?country=${encodeURIComponent(country)}&topic=${encodeURIComponent(topic)}${refresh ? '&refresh=true' : ''}`;
        const res = await fetch(url, { signal: controller.signal });
        if (res.status === 401) {
          setArticles([]);
          setSourcesHealth([]);
          return;
        }
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.message || 'Error');
        }

        const list = (data.blogs || []).filter(
          (item: DiscoverArticle) => item.title && item.url,
        );
        setArticles(list);
        setSourcesHealth(
          Array.isArray(data.sourcesHealth) ? data.sourcesHealth : [],
        );
        setFetchedAt(data.fetchedAt || new Date().toISOString());
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        console.error('Error loading discover feed:', err);
        toast.error(t('discover.errorFetching'));
      } finally {
        if (!controller.signal.aborted) {
          setLoadingFeed(false);
          setRefreshingFeed(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    if (!prefsLoaded) return;
    fetchFeed(activeCountry, activeTopic, false);
    return () => {
      feedAbortRef.current?.abort();
    };
  }, [prefsLoaded, activeCountry, activeTopic, fetchFeed]);

  const handleCountryChange = async (newCountry: DiscoverCountryCode) => {
    setActiveCountry(newCountry);
    setFilterQuery('');
    if (typeof window !== 'undefined') {
      localStorage.setItem('discover_country_initialized', '1');
    }

    await loadPreferences(newCountry);

    if (canPersist) {
      fetch('/api/discover/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: newCountry }),
      }).catch(() => undefined);
    }
  };

  const handleTopicChange = (newTopic: DiscoverTopic) => {
    setActiveTopic(newTopic);
    if (canPersist) {
      fetch('/api/discover/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultTopic: newTopic }),
      }).catch(() => undefined);
    }
  };

  const handleToggleBuiltinSource = async (
    sourceId: string,
    nextEnabled: boolean,
  ) => {
    if (!canPersist) {
      setIsLoginOpen(true);
      return;
    }

    const updatedBuiltin = builtinSources.map((s) =>
      s.id === sourceId ? { ...s, enabled: nextEnabled } : s,
    );
    setBuiltinSources(updatedBuiltin);

    const disabledSet = new Set(allDisabledSourceIds);
    if (nextEnabled) {
      disabledSet.delete(sourceId);
    } else {
      disabledSet.add(sourceId);
    }
    const disabledIds = Array.from(disabledSet);
    setAllDisabledSourceIds(disabledIds);

    try {
      const res = await fetch('/api/discover/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabledSourceIds: disabledIds }),
      });
      if (!res.ok) throw new Error('Failed');
      fetchFeed(activeCountry, activeTopic, true);
    } catch {
      toast.error(
        t('discover.errorUpdatingSources') || 'Failed to update sources.',
      );
      await loadPreferences(activeCountry);
    }
  };

  const handleEnableAllSources = async () => {
    if (!canPersist) {
      setIsLoginOpen(true);
      return;
    }
    const currentCountrySourceIds = new Set(builtinSources.map((s) => s.id));
    const remainingDisabled = allDisabledSourceIds.filter(
      (id) => !currentCountrySourceIds.has(id),
    );
    setBuiltinSources((prev) => prev.map((s) => ({ ...s, enabled: true })));
    setAllDisabledSourceIds(remainingDisabled);
    try {
      const res = await fetch('/api/discover/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabledSourceIds: remainingDisabled }),
      });
      if (!res.ok) throw new Error('Failed');
      fetchFeed(activeCountry, activeTopic, true);
    } catch {
      toast.error(
        t('discover.errorUpdatingSources') || 'Failed to update sources.',
      );
    }
  };

  const handleAddCustomSource = async (payload: {
    name: string;
    url: string;
    sourceType: 'rss' | 'domain';
    country: DiscoverCountryCode;
    topic: DiscoverCategoryTopic;
  }): Promise<boolean> => {
    try {
      const res = await fetch('/api/discover/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || 'Failed to add source.');
        return false;
      }
      setCustomSources((prev) => [data.source, ...prev]);
      toast.success(t('discover.sourceAdded') || 'Source added.');
      fetchFeed(activeCountry, activeTopic, true);
      return true;
    } catch {
      toast.error(
        t('discover.errorUpdatingSources') || 'Failed to add source.',
      );
      return false;
    }
  };

  const handleToggleCustomSource = async (id: string, nextEnabled: boolean) => {
    if (!canPersist) {
      setIsLoginOpen(true);
      return;
    }
    setCustomSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: nextEnabled } : s)),
    );
    try {
      const res = await fetch(`/api/discover/sources/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!res.ok) throw new Error('Failed');
      fetchFeed(activeCountry, activeTopic, true);
    } catch {
      toast.error(
        t('discover.errorUpdatingSources') || 'Failed to update source.',
      );
      await loadPreferences(activeCountry);
    }
  };

  const handleDeleteCustomSource = async (id: string) => {
    if (!canPersist) {
      setIsLoginOpen(true);
      return;
    }
    try {
      const res = await fetch(`/api/discover/sources/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed');
      setCustomSources((prev) => prev.filter((s) => s.id !== id));
      toast.success(t('discover.sourceDeleted') || 'Source removed.');
      fetchFeed(activeCountry, activeTopic, true);
    } catch {
      toast.error(
        t('discover.errorUpdatingSources') || 'Failed to delete source.',
      );
    }
  };

  const getSelectedChatModel = () => {
    if (typeof window === 'undefined') return null;
    const providerId = localStorage.getItem('chatModelProviderId');
    const key = localStorage.getItem('chatModelKey');
    if (providerId && key && key !== 'error') {
      return { providerId, key };
    }
    return null;
  };

  const handleCreateCustomSearch = async (prompt: string): Promise<boolean> => {
    setCreatingSearch(true);
    try {
      const res = await fetch('/api/discover/searches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          country: activeCountry,
          chatModel: getSelectedChatModel(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || t('discover.errorFetching'));
        return false;
      }

      if (data.search) {
        setCustomSearches((prev) => [data.search, ...prev]);
        toast.success(
          t('discover.customSearchAdded') ||
            'Links added to "From Your Searches".',
        );
      }
      return true;
    } catch {
      toast.error(t('discover.errorFetching'));
      return false;
    } finally {
      setCreatingSearch(false);
    }
  };

  const handleRefreshCustomSearch = async (id: string) => {
    setRefreshingSearchId(id);
    try {
      const res = await fetch(`/api/discover/searches/${id}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || t('discover.errorFetching'));
        return;
      }
      if (data.search) {
        setCustomSearches((prev) =>
          prev.map((s) => (s.id === id ? data.search : s)),
        );
      }
    } catch {
      toast.error(t('discover.errorFetching'));
    } finally {
      setRefreshingSearchId(null);
    }
  };

  const handleRefreshAllSearches = async () => {
    if (customSearches.length === 0) return;
    setRefreshingAllSearches(true);
    try {
      const updated = await Promise.all(
        customSearches.map(async (s) => {
          try {
            const res = await fetch(`/api/discover/searches/${s.id}`, {
              method: 'POST',
            });
            if (!res.ok) return s;
            const data = await res.json();
            return data.search || s;
          } catch {
            return s;
          }
        }),
      );
      setCustomSearches(updated);
      toast.success(t('discover.refreshedAll') || 'Refreshed your searches.');
    } finally {
      setRefreshingAllSearches(false);
    }
  };

  const handleDeleteCustomSearch = async (id: string) => {
    try {
      const res = await fetch(`/api/discover/searches/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed');
      setCustomSearches((prev) => prev.filter((s) => s.id !== id));
    } catch {
      toast.error(t('discover.errorFetching'));
    }
  };

  const filteredArticles = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        a.sourceName.toLowerCase().includes(q),
    );
  }, [articles, filterQuery]);

  const totalSourcesCount = builtinSources.length + customSources.length;
  const activeSourcesCount =
    builtinSources.filter((s) => s.enabled).length +
    customSources.filter((s) => s.enabled).length;

  const allSourcesDisabledForTopic = useMemo(() => {
    const combined = [...builtinSources, ...customSources];
    const forTopic =
      activeTopic === 'all'
        ? combined
        : combined.filter((s) => s.topic === activeTopic);
    return forTopic.length > 0 && forTopic.every((s) => !s.enabled);
  }, [builtinSources, customSources, activeTopic]);

  const countryMeta = getCountryMeta(activeCountry);

  return (
    <div className="py-4 pb-28 lg:pb-12 space-y-6">
      {/* Modern Header */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-light-200/70 dark:border-[#221c16]">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-[#b8864d]/30 to-[#b8864d]/10 border border-[#b8864d]/40 text-[#b8864d] shadow-sm shrink-0">
            <Compass size={28} />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black dark:text-stone-100">
              {t('discover.title')}
            </h1>
            <p className="text-xs sm:text-sm text-black/60 dark:text-stone-400 mt-1 max-w-2xl">
              {t('discover.subtitle') ||
                'Regional news sources, custom RSS feeds, and personalized link discovery.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Country Selector */}
          <div className="relative">
            <select
              aria-label={t('discover.countryLabel') || 'Country'}
              value={activeCountry}
              onChange={(e) =>
                handleCountryChange(e.target.value as DiscoverCountryCode)
              }
              className="pl-3 pr-8 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-secondary/80 dark:bg-[#14110e] text-xs sm:text-sm font-medium text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d] cursor-pointer transition"
            >
              {DISCOVER_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {t(c.nameKey)}
                </option>
              ))}
            </select>
          </div>

          {/* Sources Manager Trigger */}
          <button
            type="button"
            onClick={() => setIsSourcesModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-secondary/80 dark:bg-[#14110e] hover:border-[#b8864d]/60 text-xs sm:text-sm font-medium text-black dark:text-stone-200 transition"
          >
            <SlidersHorizontal size={15} className="text-[#b8864d]" />
            <span>{t('discover.sourcesButton') || 'Sources'}</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#b8864d]/15 text-[#9d6e3a] dark:text-[#e5b780]">
              {activeSourcesCount}/{totalSourcesCount}
            </span>
          </button>

          {/* Refresh Feed Button */}
          <button
            type="button"
            onClick={() => fetchFeed(activeCountry, activeTopic, true)}
            disabled={loadingFeed || refreshingFeed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-semibold text-xs sm:text-sm hover:brightness-110 disabled:opacity-60 transition shadow-sm"
          >
            <RefreshCw
              size={14}
              className={refreshingFeed ? 'animate-spin' : ''}
            />
            <span>{t('discover.refresh')}</span>
          </button>
        </div>
      </header>

      {/* View Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl border border-light-200 dark:border-[#28221b] bg-light-secondary/70 dark:bg-[#14110e] self-start">
          {(
            [
              {
                id: 'overview',
                label: t('discover.tabOverview') || 'Overview',
              },
              ...(canPersist
                ? [
                    {
                      id: 'searches' as ViewTab,
                      label: `${t('discover.fromYourSearches') || 'From Your Searches'} (${customSearches.length})`,
                    },
                  ]
                : []),
              {
                id: 'feed',
                label: `${countryMeta.flag} ${t('discover.tabRegionalFeed') || 'Regional Feed'}`,
              },
            ] as { id: ViewTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition',
                viewTab === tab.id
                  ? 'bg-[#b8864d] text-[#0c0a09] shadow-sm'
                  : 'text-black/65 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {fetchedAt && (
          <div className="inline-flex items-center gap-1.5 text-xs text-black/50 dark:text-stone-400">
            <Clock size={13} />
            <span>
              {t('discover.lastUpdated') || 'Updated'}:{' '}
              {formatTimeDifference(fetchedAt, locale)}
            </span>
          </div>
        )}
      </div>

      {/* Custom Search & "From Your Searches" Section - hidden for guests / unauthenticated */}
      {canPersist && (viewTab === 'overview' || viewTab === 'searches') && (
        <CustomSearchSection
          searches={customSearches}
          activeCountry={activeCountry}
          canPersist={canPersist}
          loadingSearches={loadingSearches}
          onCreateSearch={handleCreateCustomSearch}
          onRefreshSearch={handleRefreshCustomSearch}
          onRefreshAll={handleRefreshAllSearches}
          onDeleteSearch={handleDeleteCustomSearch}
          onRequireLogin={() => setIsLoginOpen(true)}
          refreshingId={refreshingSearchId}
          refreshingAll={refreshingAllSearches}
          creating={creatingSearch}
        />
      )}

      {/* Regional Sources Feed Section */}
      {(viewTab === 'overview' || viewTab === 'feed') && (
        <section className="space-y-5 pt-2">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Globe2 size={20} className="text-[#b8864d]" />
              <h2 className="text-lg sm:text-xl font-bold text-black dark:text-stone-100">
                {countryMeta.flag}{' '}
                {t('discover.regionalFeedTitle') || 'Regional Headlines'}
              </h2>
              {!loadingFeed && articles.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/5 dark:bg-white/5 text-black/70 dark:text-stone-300 border border-light-200 dark:border-[#2e261f]">
                  {filteredArticles.length}
                </span>
              )}
            </div>

            {/* Instant feed filter */}
            <div className="relative w-full lg:w-72">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
              />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={
                  t('discover.filterPlaceholder') || 'Filter headlines...'
                }
                className="w-full pl-9 pr-8 py-1.5 rounded-xl border border-light-200 dark:border-[#282119] bg-light-secondary/70 dark:bg-[#14110e] text-xs text-black dark:text-stone-200 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d] transition"
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-black/40 hover:text-black dark:text-stone-500 dark:hover:text-stone-200"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Topic Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {DISCOVER_TOPICS.map((topicKey) => {
              const isActive = activeTopic === topicKey;
              return (
                <button
                  key={topicKey}
                  type="button"
                  onClick={() => handleTopicChange(topicKey)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-medium text-nowrap border transition',
                    isActive
                      ? 'bg-[#b8864d]/20 text-[#9d6e3a] dark:text-[#e5b780] border-[#b8864d] shadow-sm'
                      : 'border-light-200 dark:border-[#28221b] bg-light-secondary/60 dark:bg-[#14110e] text-black/70 dark:text-stone-400 hover:border-[#b8864d]/50 hover:text-black dark:hover:text-stone-200',
                  )}
                >
                  {t(TOPIC_LABEL_KEYS[topicKey])}
                </button>
              );
            })}
          </div>

          {/* Feed Body */}
          {loadingFeed ? (
            <DiscoverSkeleton />
          ) : allSourcesDisabledForTopic ? (
            <div className="rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/50 dark:bg-[#14110e]/60 p-10 text-center space-y-4">
              <p className="text-sm text-black/70 dark:text-stone-300">
                {t('discover.allSourcesDisabled') ||
                  'All sources for this category are currently disabled.'}
              </p>
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsSourcesModalOpen(true)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#b8864d]/40 text-[#9d6e3a] dark:text-[#e5b780] hover:bg-[#b8864d]/10 transition"
                >
                  {t('discover.sourcesButton') || 'Manage sources'}
                </button>
                <button
                  type="button"
                  onClick={handleEnableAllSources}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] hover:brightness-110 transition"
                >
                  {t('discover.enableAllSources') || 'Enable all'}
                </button>
              </div>
            </div>
          ) : filteredArticles.length === 0 ? (
            <div className="rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/50 dark:bg-[#14110e]/60 p-10 text-center space-y-4">
              <p className="text-sm text-black/65 dark:text-stone-400">
                {filterQuery
                  ? t('discover.noFilterMatches') ||
                    'No articles match your filter.'
                  : t('discover.noArticlesFound')}
              </p>
              <div className="flex justify-center gap-3">
                {filterQuery ? (
                  <button
                    type="button"
                    onClick={() => setFilterQuery('')}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#b8864d]/15 text-[#9d6e3a] dark:text-[#e5b780] border border-[#b8864d]/30"
                  >
                    {t('common.resetFilters') || 'Reset filters'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => fetchFeed(activeCountry, activeTopic, true)}
                    className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] hover:brightness-110 transition"
                  >
                    {t('discover.refresh')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <FeaturedArticleCard item={filteredArticles[0]} />

              {filteredArticles.length > 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredArticles.slice(1).map((item, idx) => (
                    <ArticleCard key={`${item.id}-${idx}`} item={item} />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Sources Management Modal */}
      <SourcesManagerModal
        isOpen={isSourcesModalOpen}
        setIsOpen={setIsSourcesModalOpen}
        activeCountry={activeCountry}
        builtinSources={builtinSources}
        customSources={customSources}
        sourcesHealth={sourcesHealth}
        canPersist={canPersist}
        onToggleBuiltin={handleToggleBuiltinSource}
        onEnableAll={handleEnableAllSources}
        onAddCustomSource={handleAddCustomSource}
        onToggleCustomSource={handleToggleCustomSource}
        onDeleteCustomSource={handleDeleteCustomSource}
        onRequireLogin={() => {
          setIsSourcesModalOpen(false);
          setIsLoginOpen(true);
        }}
      />

      {/* Login Modal for Multi-User Guest Interactions */}
      <LoginDialog
        isOpen={isLoginOpen}
        setIsOpen={setIsLoginOpen}
        currentUser={currentUser}
        onAuthChange={async () => {
          await fetchCurrentUser();
          await loadPreferences(activeCountry);
          await loadCustomSearches();
        }}
        hasAdminPassword={hasAdminPassword}
        instanceMode={instanceMode}
      />
    </div>
  );
};

export default DiscoverPage;
