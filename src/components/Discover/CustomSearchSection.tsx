'use client';

import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Search,
  RefreshCw,
  Trash2,
  Loader2,
  BookmarkCheck,
  Clock,
  Info,
} from 'lucide-react';
import {
  DiscoverArticle,
  DiscoverCountryCode,
  DiscoverCustomSearchItem,
} from '@/lib/discover/types';
import { getCountryMeta } from '@/lib/discover/catalog';
import { useTranslation } from '@/lib/i18n';
import { cn, formatTimeDifference } from '@/lib/utils';
import ArticleCard from './ArticleCard';

interface CustomSearchSectionProps {
  searches: DiscoverCustomSearchItem[];
  activeCountry: DiscoverCountryCode;
  canPersist: boolean;
  loadingSearches: boolean;
  onCreateSearch: (prompt: string) => Promise<boolean>;
  onRefreshSearch: (id: string) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onDeleteSearch: (id: string) => Promise<void>;
  onRequireLogin: () => void;
  refreshingId: string | null;
  refreshingAll: boolean;
  creating: boolean;
}

const CustomSearchSection = ({
  searches,
  activeCountry,
  canPersist,
  loadingSearches,
  onCreateSearch,
  onRefreshSearch,
  onRefreshAll,
  onDeleteSearch,
  onRequireLogin,
  refreshingId,
  refreshingAll,
  creating,
}: CustomSearchSectionProps) => {
  const { t, locale } = useTranslation();
  const [promptInput, setPromptInput] = useState('');
  const [selectedSearchId, setSelectedSearchId] = useState<string>('all');

  const countryMeta = getCountryMeta(activeCountry);

  const examples = [
    t('discover.exampleQuery1') || 'I want news about artificial intelligence',
    t('discover.exampleQuery2') ||
      'Latest cybersecurity vulnerabilities and alerts',
    t('discover.exampleQuery3') || 'Clean energy and battery breakthroughs',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (trimmed.length < 2 || creating) return;
    const ok = await onCreateSearch(trimmed);
    if (ok) {
      setPromptInput('');
      setSelectedSearchId('all');
    }
  };

  const handleExampleClick = async (exampleText: string) => {
    setPromptInput(exampleText);
    if (creating) return;
    const ok = await onCreateSearch(exampleText);
    if (ok) {
      setPromptInput('');
      setSelectedSearchId('all');
    }
  };

  const activeFilterValid =
    selectedSearchId === 'all' ||
    searches.some((s) => s.id === selectedSearchId);
  const effectiveSelectedId = activeFilterValid ? selectedSearchId : 'all';

  const selectedSearch = useMemo(
    () => searches.find((s) => s.id === effectiveSelectedId) || null,
    [searches, effectiveSelectedId],
  );

  const displayedArticles = useMemo<DiscoverArticle[]>(() => {
    if (effectiveSelectedId !== 'all' && selectedSearch) {
      return selectedSearch.results || [];
    }

    const seen = new Set<string>();
    const combined: DiscoverArticle[] = [];
    for (const s of searches) {
      for (const item of s.results || []) {
        const key = item.url.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          combined.push({
            ...item,
            matchedSearchId: item.matchedSearchId || s.id,
            matchedSearchLabel: item.matchedSearchLabel || s.label,
          });
        }
      }
    }

    combined.sort((a, b) => {
      const tA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      const tB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return tB - tA;
    });

    return combined.slice(0, 24);
  }, [searches, effectiveSelectedId, selectedSearch]);

  return (
    <section className="space-y-6">
      {/* Natural-language Search Request Builder */}
      <div className="rounded-2xl border border-[#b8864d]/30 bg-gradient-to-br from-[#b8864d]/[0.08] via-light-secondary/90 to-light-secondary/60 dark:from-[#b8864d]/[0.12] dark:via-[#14110e] dark:to-[#110e0c] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#b8864d]/20 text-[#b8864d] border border-[#b8864d]/30">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-black dark:text-stone-100">
                {t('discover.customSearchTitle') ||
                  'Describe what you are looking for'}
              </h2>
              <p className="text-xs text-black/60 dark:text-stone-400">
                {t('discover.customSearchSubtitle') ||
                  'Write in plain words what topics or news you want to follow — Vane will search for matching links and collect them below.'}
              </p>
            </div>
          </div>

          <span className="self-start sm:self-center inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-black/5 dark:bg-white/5 text-black/70 dark:text-stone-300 border border-light-200 dark:border-[#2e261f] shrink-0">
            <span>{countryMeta.flag}</span>
            <span>{t(countryMeta.nameKey)}</span>
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
              />
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={
                  t('discover.customSearchPlaceholder') ||
                  'e.g., I want news about artificial intelligence'
                }
                maxLength={500}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-light-200 dark:border-[#332a21] bg-light-primary dark:bg-[#0c0a09]/80 text-sm text-black dark:text-stone-100 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d] transition"
              />
            </div>

            <button
              type="submit"
              disabled={creating || promptInput.trim().length < 2}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-semibold text-xs sm:text-sm hover:brightness-110 active:scale-[0.99] disabled:opacity-50 transition shadow-sm shrink-0"
            >
              {creating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>
                    {t('discover.searchingLinks') || 'Searching links...'}
                  </span>
                </>
              ) : (
                <>
                  <Search size={15} />
                  <span>{t('discover.searchAndWatch') || 'Search & add'}</span>
                </>
              )}
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-black/50 dark:text-stone-400">
            {t('discover.tryExamples') || 'Examples:'}
          </span>
          {examples.map((ex, idx) => (
            <button
              key={idx}
              type="button"
              disabled={creating}
              onClick={() => handleExampleClick(ex)}
              className="text-[11px] px-2.5 py-1 rounded-full border border-[#b8864d]/30 bg-light-primary/70 dark:bg-[#1a1612]/80 text-black/75 dark:text-stone-300 hover:border-[#b8864d] hover:text-[#9d6e3a] dark:hover:text-[#e5b780] transition disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated "From Your Searches" Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookmarkCheck size={20} className="text-[#b8864d]" />
            <h2 className="text-lg sm:text-xl font-bold text-black dark:text-stone-100">
              {t('discover.fromYourSearches') || 'From Your Searches'}
            </h2>
            {searches.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#b8864d]/15 text-[#9d6e3a] dark:text-[#e5b780] border border-[#b8864d]/25">
                {displayedArticles.length}
              </span>
            )}
          </div>

          {searches.length > 0 && canPersist && (
            <button
              type="button"
              onClick={onRefreshAll}
              disabled={refreshingAll || creating}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-light-200 dark:border-[#28221b] bg-light-secondary/70 dark:bg-[#14110e] text-black/75 dark:text-stone-300 hover:border-[#b8864d]/50 transition disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={refreshingAll ? 'animate-spin' : ''}
              />
              <span>{t('discover.refreshAll') || 'Refresh all'}</span>
            </button>
          )}
        </div>

        {!canPersist && searches.length > 0 && (
          <div className="p-3 rounded-xl border border-[#b8864d]/30 bg-[#b8864d]/10 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-black/80 dark:text-stone-200">
              <Info size={14} className="text-[#b8864d] shrink-0" />
              <span>
                {t('discover.guestEphemeralNotice') ||
                  'Showing temporary search results. Log in to save your watched topics permanently.'}
              </span>
            </div>
            <button
              onClick={onRequireLogin}
              className="px-3 py-1 rounded-lg bg-[#b8864d] text-[#0c0a09] font-semibold shrink-0"
            >
              {t('auth.login') || 'Log In'}
            </button>
          </div>
        )}

        {loadingSearches ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-64 rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/50 dark:bg-[#14110e]/60"
              />
            ))}
          </div>
        ) : searches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-light-300 dark:border-[#332a21] bg-light-secondary/40 dark:bg-[#14110e]/40 p-6 text-center">
            <p className="text-xs sm:text-sm text-black/60 dark:text-stone-400 max-w-xl mx-auto">
              {t('discover.emptyCustomSearches') ||
                'You do not have any saved search topics yet. Describe what interests you above to populate this section with curated links.'}
            </p>
          </div>
        ) : (
          <>
            {/* Topic filter pills */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSearchId('all')}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium border transition',
                  effectiveSelectedId === 'all'
                    ? 'bg-[#b8864d] text-[#0c0a09] border-[#b8864d] shadow-sm'
                    : 'border-light-200 dark:border-[#2e261f] bg-light-secondary/70 dark:bg-[#14110e] text-black/75 dark:text-stone-300 hover:border-[#b8864d]/50',
                )}
              >
                {t('discover.allTopics') || 'All'} ({searches.length})
              </button>

              {searches.map((searchItem) => {
                const isActive = effectiveSelectedId === searchItem.id;
                const isRefreshingThis = refreshingId === searchItem.id;
                return (
                  <div
                    key={searchItem.id}
                    className={cn(
                      'inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-xs font-medium border transition',
                      isActive
                        ? 'bg-[#b8864d]/20 text-[#9d6e3a] dark:text-[#e5b780] border-[#b8864d]'
                        : 'border-light-200 dark:border-[#2e261f] bg-light-secondary/70 dark:bg-[#14110e] text-black/75 dark:text-stone-300 hover:border-[#b8864d]/50',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSearchId(searchItem.id)}
                      className="flex items-center gap-1.5"
                    >
                      <span className="max-w-[180px] truncate">
                        {searchItem.label}
                      </span>
                      <span className="text-[10px] opacity-70">
                        ({searchItem.results?.length || 0})
                      </span>
                    </button>

                    {canPersist && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRefreshSearch(searchItem.id)}
                          disabled={isRefreshingThis}
                          title={t('discover.refresh') || 'Refresh'}
                          className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition"
                        >
                          <RefreshCw
                            size={11}
                            className={isRefreshingThis ? 'animate-spin' : ''}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSearch(searchItem.id)}
                          title={t('common.delete') || 'Delete'}
                          className="p-1 rounded-full hover:bg-red-500/15 hover:text-red-500 transition"
                        >
                          <Trash2 size={11} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Selected search transparency bar */}
            {selectedSearch && (
              <div className="p-3 rounded-xl border border-light-200/70 dark:border-[#28221b] bg-light-secondary/50 dark:bg-[#14110e]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-black/55 dark:text-stone-400">
                    {t('discover.queriesUsed') || 'Queries:'}
                  </span>
                  {(selectedSearch.queries || []).map((q, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-black/80 dark:text-stone-200 font-mono text-[11px]"
                    >
                      {q}
                    </span>
                  ))}
                </div>
                {selectedSearch.lastSearchedAt && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-black/50 dark:text-stone-400">
                    <Clock size={11} />
                    {formatTimeDifference(
                      selectedSearch.lastSearchedAt,
                      locale,
                    )}
                  </span>
                )}
              </div>
            )}

            {/* Matched links grid */}
            {displayedArticles.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {displayedArticles.map((article, idx) => (
                  <ArticleCard
                    key={`${article.id}-${idx}`}
                    item={article}
                    showSearchBadge={effectiveSelectedId === 'all'}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/50 dark:bg-[#14110e]/50 p-8 text-center space-y-3">
                <p className="text-sm text-black/60 dark:text-stone-400">
                  {t('discover.noCustomSearchResults') ||
                    'No links found for this description yet.'}
                </p>
                {selectedSearch && canPersist && (
                  <button
                    type="button"
                    onClick={() => onRefreshSearch(selectedSearch.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#b8864d]/15 text-[#9d6e3a] dark:text-[#e5b780] border border-[#b8864d]/30 hover:bg-[#b8864d]/25 transition"
                  >
                    <RefreshCw size={13} />
                    <span>{t('discover.refresh') || 'Refresh'}</span>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};

export default CustomSearchSection;
