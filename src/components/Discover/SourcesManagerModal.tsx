'use client';

import React, { Fragment, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from '@headlessui/react';
import {
  X,
  Plus,
  Trash2,
  Rss,
  Globe,
  CheckCircle2,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  DiscoverCategoryTopic,
  DiscoverCountryCode,
  DiscoverSource,
  DiscoverSourceHealth,
} from '@/lib/discover/types';
import { DISCOVER_TOPICS, getCountryMeta } from '@/lib/discover/catalog';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface SourcesManagerModalProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  activeCountry: DiscoverCountryCode;
  builtinSources: DiscoverSource[];
  customSources: DiscoverSource[];
  sourcesHealth: DiscoverSourceHealth[];
  canPersist: boolean;
  onToggleBuiltin: (sourceId: string, nextEnabled: boolean) => Promise<void>;
  onEnableAll: () => Promise<void>;
  onAddCustomSource: (payload: {
    name: string;
    url: string;
    sourceType: 'rss' | 'domain';
    country: DiscoverCountryCode;
    topic: DiscoverCategoryTopic;
  }) => Promise<boolean>;
  onToggleCustomSource: (id: string, nextEnabled: boolean) => Promise<void>;
  onDeleteCustomSource: (id: string) => Promise<void>;
  onRequireLogin: () => void;
}

const TOPIC_LABEL_KEYS: Record<DiscoverCategoryTopic, string> = {
  world: 'discover.world',
  tech: 'discover.techScience',
  finance: 'discover.finance',
  science: 'discover.science',
  culture: 'discover.artCulture',
  sports: 'discover.sports',
  entertainment: 'discover.entertainment',
};

const SourcesManagerModal = ({
  isOpen,
  setIsOpen,
  activeCountry,
  builtinSources,
  customSources,
  sourcesHealth,
  canPersist,
  onToggleBuiltin,
  onEnableAll,
  onAddCustomSource,
  onToggleCustomSource,
  onDeleteCustomSource,
  onRequireLogin,
}: SourcesManagerModalProps) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'builtin' | 'custom'>('builtin');

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [sourceType, setSourceType] = useState<'rss' | 'domain'>('rss');
  const [topic, setTopic] = useState<DiscoverCategoryTopic>('tech');
  const [scopeCountry, setScopeCountry] = useState<'current' | 'GLOBAL'>(
    'current',
  );
  const [submitting, setSubmitting] = useState(false);

  const healthMap = new Map(sourcesHealth.map((h) => [h.sourceId, h]));
  const countryMeta = getCountryMeta(activeCountry);

  const categoryTopics = DISCOVER_TOPICS.filter(
    (tp): tp is DiscoverCategoryTopic => tp !== 'all',
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPersist) {
      onRequireLogin();
      return;
    }
    if (!name.trim() || !url.trim()) return;

    setSubmitting(true);
    try {
      const ok = await onAddCustomSource({
        name: name.trim(),
        url: url.trim(),
        sourceType,
        country: scopeCountry === 'GLOBAL' ? 'GLOBAL' : activeCountry,
        topic,
      });
      if (ok) {
        setName('');
        setUrl('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderHealthBadge = (sourceId: string) => {
    const h = healthMap.get(sourceId);
    if (!h) return null;

    if (h.status === 'ok') {
      return (
        <span
          title={t('discover.healthOk') || 'Active'}
          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          {h.itemCount}
        </span>
      );
    }

    if (h.status === 'empty') {
      return (
        <span
          title={t('discover.healthEmpty') || 'No recent items'}
          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />0
        </span>
      );
    }

    return (
      <span
        title={t('discover.healthError') || 'Fetch error'}
        className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />!
      </span>
    );
  };

  const disabledCount = builtinSources.filter((s) => !s.enabled).length;

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog
        as="div"
        className="relative z-50"
        onClose={() => setIsOpen(false)}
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
          <DialogBackdrop className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
        </TransitionChild>

        <div className="fixed inset-0 overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
          <TransitionChild
            as={Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0 scale-95"
            enterTo="opacity-100 scale-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100 scale-100"
            leaveTo="opacity-0 scale-95"
          >
            <DialogPanel className="w-full max-w-2xl rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-primary dark:bg-[#14110e] shadow-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-light-200/70 dark:border-[#28221b] flex items-center justify-between gap-4">
                <div>
                  <DialogTitle className="text-lg font-bold text-black dark:text-stone-100 flex items-center gap-2">
                    <span>{countryMeta.flag}</span>
                    <span>
                      {t('discover.manageSourcesTitle') || 'Watched Sources'}
                    </span>
                  </DialogTitle>
                  <p className="text-xs text-black/60 dark:text-stone-400 mt-0.5">
                    {t('discover.manageSourcesSubtitle') ||
                      'Choose regional feeds or add your own RSS feeds and websites.'}
                  </p>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-2 rounded-xl text-black/50 dark:text-stone-400 hover:bg-black/5 dark:hover:bg-white/5 transition"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="px-6 pt-4 flex items-center justify-between gap-3 border-b border-light-200/60 dark:border-[#28221b]">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setActiveTab('builtin')}
                    className={cn(
                      'px-3.5 py-2 text-xs font-semibold rounded-t-xl border-b-2 transition',
                      activeTab === 'builtin'
                        ? 'border-[#b8864d] text-[#9d6e3a] dark:text-[#e5b780]'
                        : 'border-transparent text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                    )}
                  >
                    {t('discover.builtinSourcesTab') || 'Country Sources'} (
                    {builtinSources.length})
                  </button>
                  <button
                    onClick={() => setActiveTab('custom')}
                    className={cn(
                      'px-3.5 py-2 text-xs font-semibold rounded-t-xl border-b-2 transition',
                      activeTab === 'custom'
                        ? 'border-[#b8864d] text-[#9d6e3a] dark:text-[#e5b780]'
                        : 'border-transparent text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                    )}
                  >
                    {t('discover.customSourcesTab') || 'Your Custom Sources'} (
                    {customSources.length})
                  </button>
                </div>

                {activeTab === 'builtin' && disabledCount > 0 && (
                  <button
                    onClick={onEnableAll}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b8864d] hover:underline pb-2"
                  >
                    <RotateCcw size={13} />
                    {t('discover.enableAllSources') || 'Enable all'}
                  </button>
                )}
              </div>

              <div className="p-6 max-h-[65vh] overflow-y-auto space-y-4">
                {!canPersist && (
                  <div className="p-3 rounded-xl border border-[#b8864d]/30 bg-[#b8864d]/10 flex items-center justify-between gap-3 text-xs">
                    <span className="text-black/80 dark:text-stone-200">
                      {t('discover.loginToCustomizeSources') ||
                        'Log in to save custom sources and source preferences.'}
                    </span>
                    <button
                      onClick={onRequireLogin}
                      className="px-3 py-1 rounded-lg bg-[#b8864d] text-[#0c0a09] font-semibold shrink-0"
                    >
                      {t('auth.login') || 'Log In'}
                    </button>
                  </div>
                )}

                {activeTab === 'builtin' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {builtinSources.map((src) => (
                      <div
                        key={src.id}
                        className={cn(
                          'p-3.5 rounded-xl border transition flex items-center justify-between gap-3',
                          src.enabled
                            ? 'border-light-200 dark:border-[#28221b] bg-light-secondary/70 dark:bg-[#1a1612]'
                            : 'border-light-200/50 dark:border-[#221c16] bg-black/[0.02] dark:bg-white/[0.01] opacity-60',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-black dark:text-stone-100 truncate">
                              {src.name}
                            </span>
                            {renderHealthBadge(src.id)}
                          </div>
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-black/50 dark:text-stone-400">
                            <span className="truncate">{src.domain}</span>
                            <span>•</span>
                            <span className="shrink-0 text-[#9d6e3a] dark:text-[#d4a373]">
                              {t(TOPIC_LABEL_KEYS[src.topic]) || src.topic}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={src.enabled}
                          onClick={() => onToggleBuiltin(src.id, !src.enabled)}
                          className={cn(
                            'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200',
                            src.enabled
                              ? 'bg-[#b8864d]'
                              : 'bg-black/20 dark:bg-white/15',
                          )}
                        >
                          <span
                            className={cn(
                              'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200',
                              src.enabled ? 'translate-x-4' : 'translate-x-0',
                            )}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAdd}
                      className="p-4 rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/70 dark:bg-[#1a1612] space-y-3"
                    >
                      <div className="text-xs font-semibold text-black dark:text-stone-100 flex items-center gap-1.5">
                        <Plus size={14} className="text-[#b8864d]" />
                        <span>
                          {t('discover.addCustomSourceTitle') ||
                            'Add custom source'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={
                            t('discover.sourceNamePlaceholder') ||
                            'Source name (e.g. Hacker News)'
                          }
                          maxLength={80}
                          required
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-primary dark:bg-[#14110e] text-xs text-black dark:text-stone-100 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d]"
                        />

                        <input
                          type="text"
                          value={url}
                          onChange={(e) => setUrl(e.target.value)}
                          placeholder={
                            sourceType === 'rss'
                              ? t('discover.sourceUrlRssPlaceholder') ||
                                'https://example.com/feed.xml'
                              : t('discover.sourceUrlDomainPlaceholder') ||
                                'example.com'
                          }
                          maxLength={500}
                          required
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-primary dark:bg-[#14110e] text-xs text-black dark:text-stone-100 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <select
                          value={sourceType}
                          onChange={(e) =>
                            setSourceType(e.target.value as 'rss' | 'domain')
                          }
                          className="px-3 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-primary dark:bg-[#14110e] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                        >
                          <option value="rss">
                            {t('discover.sourceTypeRss') || 'RSS / Atom Feed'}
                          </option>
                          <option value="domain">
                            {t('discover.sourceTypeDomain') || 'Website Domain'}
                          </option>
                        </select>

                        <select
                          value={topic}
                          onChange={(e) =>
                            setTopic(e.target.value as DiscoverCategoryTopic)
                          }
                          className="px-3 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-primary dark:bg-[#14110e] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                        >
                          {categoryTopics.map((tp) => (
                            <option key={tp} value={tp}>
                              {t(TOPIC_LABEL_KEYS[tp]) || tp}
                            </option>
                          ))}
                        </select>

                        <select
                          value={scopeCountry}
                          onChange={(e) =>
                            setScopeCountry(
                              e.target.value as 'current' | 'GLOBAL',
                            )
                          }
                          className="px-3 py-2 rounded-xl border border-light-200 dark:border-[#2e261f] bg-light-primary dark:bg-[#14110e] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                        >
                          <option value="current">
                            {countryMeta.flag} {t(countryMeta.nameKey)}
                          </option>
                          {activeCountry !== 'GLOBAL' && (
                            <option value="GLOBAL">
                              🌍 {t('discover.countries.GLOBAL')}
                            </option>
                          )}
                        </select>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submitting || !name.trim() || !url.trim()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-semibold text-xs hover:brightness-110 disabled:opacity-50 transition"
                        >
                          {submitting ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Plus size={14} />
                          )}
                          <span>
                            {t('discover.addSourceButton') || 'Add source'}
                          </span>
                        </button>
                      </div>
                    </form>

                    {customSources.length === 0 ? (
                      <div className="text-center py-8 text-xs text-black/50 dark:text-stone-400">
                        {t('discover.noCustomSources') ||
                          'No custom sources added yet for this region.'}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {customSources.map((src) => (
                          <div
                            key={src.id}
                            className="p-3.5 rounded-xl border border-light-200 dark:border-[#28221b] bg-light-secondary/60 dark:bg-[#1a1612] flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="p-2 rounded-lg bg-[#b8864d]/15 text-[#b8864d] shrink-0">
                                {src.sourceType === 'rss' ? (
                                  <Rss size={15} />
                                ) : (
                                  <Globe size={15} />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-black dark:text-stone-100 truncate">
                                    {src.name}
                                  </span>
                                  {renderHealthBadge(src.id)}
                                </div>
                                <div className="text-[11px] text-black/50 dark:text-stone-400 truncate">
                                  {src.url}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={src.enabled}
                                onClick={() =>
                                  onToggleCustomSource(src.id, !src.enabled)
                                }
                                className={cn(
                                  'relative inline-flex h-5 w-9 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200',
                                  src.enabled
                                    ? 'bg-[#b8864d]'
                                    : 'bg-black/20 dark:bg-white/15',
                                )}
                              >
                                <span
                                  className={cn(
                                    'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200',
                                    src.enabled
                                      ? 'translate-x-4'
                                      : 'translate-x-0',
                                  )}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomSource(src.id)}
                                title={t('common.delete') || 'Delete'}
                                className="p-1.5 rounded-lg text-black/45 dark:text-stone-500 hover:text-red-500 hover:bg-red-500/10 transition"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 border-t border-light-200/70 dark:border-[#28221b] flex justify-end bg-light-secondary/40 dark:bg-[#110e0c]">
                <button
                  onClick={() => setIsOpen(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-black dark:text-stone-200 transition"
                >
                  <CheckCircle2 size={14} className="text-[#b8864d]" />
                  <span>{t('common.close') || 'Done'}</span>
                </button>
              </div>
            </DialogPanel>
          </TransitionChild>
        </div>
      </Dialog>
    </Transition>
  );
};

export default SourcesManagerModal;
