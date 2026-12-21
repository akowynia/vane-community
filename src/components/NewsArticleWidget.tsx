'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Newspaper, ArrowUpRight } from 'lucide-react';
import {
  HomeWidgetVariant,
  NewsWidgetSettings,
  NewsWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './HomeWidgets/WidgetCardShell';

interface Article {
  title: string;
  content: string;
  url: string;
  thumbnail: string;
}

interface NewsArticleWidgetProps {
  variant?: NewsWidgetVariant;
  settings?: NewsWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const formatThumbnail = (thumbnail?: string): string => {
  if (!thumbnail) return '';
  try {
    const parsed = new URL(thumbnail);
    if (
      parsed.hostname.includes('bing.net') ||
      parsed.hostname.includes('bing.com')
    ) {
      const id = parsed.searchParams.get('id');
      if (id) {
        return `${parsed.origin}${parsed.pathname}?id=${id}`;
      }
    }
    return thumbnail;
  } catch {
    return thumbnail;
  }
};

const NewsArticleWidget = ({
  variant = 'featured',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}: NewsArticleWidgetProps) => {
  const { t } = useTranslation();
  const [articles, setArticles] = useState<Article[]>([]);
  const [featuredArticle, setFeaturedArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [thumbError, setThumbError] = useState(false);

  const country = settings?.country ?? 'auto';
  const topic = settings?.topic ?? 'all';

  const fetchNews = useCallback(async () => {
    setLoading(true);
    setError(false);
    setThumbError(false);
    try {
      const params = new URLSearchParams({ mode: 'preview' });
      if (country && country !== 'auto') {
        params.set('country', country);
      }
      if (topic && topic !== 'all') {
        params.set('topic', topic);
      }
      const res = await fetch(`/api/discover?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const valid = (Array.isArray(data?.blogs) ? data.blogs : []).filter(
        (a: Article) => a && a.title && a.url,
      );
      setArticles(valid);
      const withThumb = valid.filter((a: Article) => a.thumbnail);
      const pool = withThumb.length > 0 ? withThumb : valid;
      if (pool.length > 0) {
        setFeaturedArticle(pool[Math.floor(Math.random() * pool.length)]);
      } else {
        setFeaturedArticle(null);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [country, topic]);

  useEffect(() => {
    fetchNews();
  }, [fetchNews]);

  const topicBadge =
    topic && topic !== 'all'
      ? topic.charAt(0).toUpperCase() + topic.slice(1)
      : undefined;

  return (
    <WidgetCardShell
      type="news"
      title={t('widgets.newsTitle') || 'Local news'}
      variant={variant}
      badge={topicBadge}
      loading={loading}
      onRefresh={fetchNews}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className={variant === 'compact' ? 'min-h-[86px]' : 'min-h-[128px]'}
    >
      {loading ? (
        <div className="animate-pulse flex flex-col justify-between h-full">
          <div className="space-y-2 my-1">
            <div className="h-3.5 w-full rounded bg-light-200 dark:bg-[#25201a]" />
            <div className="h-3.5 w-4/5 rounded bg-light-200 dark:bg-[#25201a]" />
          </div>
          <div className="flex flex-row justify-between pt-2 border-t border-light-200/50 dark:border-[#28221b]/60">
            <div className="h-3 w-16 rounded bg-light-200 dark:bg-[#25201a]" />
          </div>
        </div>
      ) : error ? (
        <div className="w-full text-xs text-red-400 my-auto">
          {t('widgets.couldNotLoadNews')}
        </div>
      ) : variant === 'headlines' ? (
        articles.length > 0 ? (
          <div className="space-y-1.5">
            {articles.slice(0, 3).map((item, idx) => (
              <a
                key={`${item.url}-${idx}`}
                href={`/?q=${encodeURIComponent(t('widgets.summaryPrefix', { url: item.url }))}`}
                className="group flex items-center justify-between gap-2 py-0.5 text-xs text-black/85 dark:text-stone-200 hover:text-black dark:hover:text-[#e5b780] transition-colors"
              >
                <span className="truncate">{item.title}</span>
                <ArrowUpRight
                  size={12}
                  className="shrink-0 text-black/30 dark:text-stone-500 group-hover:text-bronze-500"
                />
              </a>
            ))}
          </div>
        ) : (
          <div className="my-auto text-xs text-black/50 dark:text-stone-400">
            {t('widgets.couldNotLoadNews')}
          </div>
        )
      ) : variant === 'compact' && featuredArticle ? (
        <a
          href={`/?q=${encodeURIComponent(t('widgets.summaryPrefix', { url: featuredArticle.url }))}`}
          className="group flex items-center justify-between gap-2 my-auto"
        >
          <span className="text-xs font-medium text-black/85 dark:text-stone-200 line-clamp-2 group-hover:text-black dark:group-hover:text-[#e5b780] transition-colors">
            {featuredArticle.title}
          </span>
          <ArrowUpRight
            size={14}
            className="shrink-0 text-black/35 dark:text-stone-500 group-hover:text-bronze-500"
          />
        </a>
      ) : featuredArticle ? (
        <a
          href={`/?q=${encodeURIComponent(t('widgets.summaryPrefix', { url: featuredArticle.url }))}`}
          className="flex flex-col justify-between h-full group"
        >
          <div className="flex flex-row items-center space-x-3 my-0.5 overflow-hidden">
            {featuredArticle.thumbnail && !thumbError ? (
              <div className="relative w-11 h-11 min-w-11 max-w-11 rounded-lg overflow-hidden shrink-0 border border-light-200/50 dark:border-[#28221b]">
                <img
                  className="object-cover w-full h-full bg-light-200 dark:bg-[#25201a] group-hover:scale-105 transition-transform duration-300"
                  src={formatThumbnail(featuredArticle.thumbnail)}
                  alt={featuredArticle.title}
                  onError={() => setThumbError(true)}
                />
              </div>
            ) : (
              <div className="w-11 h-11 min-w-11 max-w-11 rounded-lg shrink-0 border border-[#b8864d]/30 bg-[#b8864d]/15 flex items-center justify-center text-[#b8864d]">
                <Newspaper size={18} />
              </div>
            )}
            <div className="font-medium text-xs sm:text-[13px] text-black/85 dark:text-stone-200 leading-snug line-clamp-2 group-hover:text-black dark:group-hover:text-[#e5b780] transition-colors">
              {featuredArticle.title}
            </div>
          </div>
          <div className="flex flex-row justify-between w-full pt-2 border-t border-light-200/50 dark:border-[#28221b]/60 text-[11px] text-black/50 dark:text-stone-400 font-medium">
            <span className="truncate max-w-[180px]">
              {featuredArticle.content || 'Top news story'}
            </span>
            <span className="shrink-0">{t('widgets.now')}</span>
          </div>
        </a>
      ) : (
        <div className="my-auto text-xs text-black/50 dark:text-stone-400">
          {t('widgets.couldNotLoadNews')}
        </div>
      )}
    </WidgetCardShell>
  );
};

export default NewsArticleWidget;
