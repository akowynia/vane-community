'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Sparkles, Clock } from 'lucide-react';
import { DiscoverArticle } from '@/lib/discover/types';
import { useTranslation } from '@/lib/i18n';
import { formatTimeDifference } from '@/lib/utils';
import ArticleVisual, { getSafeHttpHref } from './ArticleVisual';

interface FeaturedArticleCardProps {
  item: DiscoverArticle;
}

const FeaturedArticleCard = ({ item }: FeaturedArticleCardProps) => {
  const { t, locale } = useTranslation();
  const [faviconError, setFaviconError] = useState(false);

  const safeHref = getSafeHttpHref(item.url);
  if (!safeHref) return null;

  const summaryHref = `/?q=${encodeURIComponent(
    t('widgets.summaryPrefix', { url: safeHref }),
  )}`;

  const publishedLabel = item.publishedAt
    ? formatTimeDifference(item.publishedAt, locale)
    : null;

  return (
    <article className="group grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/80 dark:bg-[#14110e]/95 hover:border-[#b8864d]/50 transition-all duration-200 overflow-hidden shadow-sm hover:shadow-md">
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="lg:col-span-6 relative min-h-[220px] lg:min-h-[300px] overflow-hidden bg-light-200/40 dark:bg-[#1b1612] block"
      >
        <ArticleVisual
          thumbnail={item.thumbnail}
          title={item.title}
          topic={item.topic}
          sourceDomain={item.sourceDomain}
          iconSize={48}
        />

        <div className="absolute top-4 left-4 flex items-center gap-2 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-light-primary/90 dark:bg-[#0c0a09]/85 backdrop-blur-md text-black/85 dark:text-stone-200 border border-light-200/70 dark:border-[#3d342a]/80 shadow-sm">
            {item.sourceFavicon && !faviconError ? (
              <img
                src={item.sourceFavicon}
                alt=""
                onError={() => setFaviconError(true)}
                className="w-4 h-4 rounded-sm shrink-0"
              />
            ) : (
              <span className="w-4 h-4 rounded-sm bg-[#b8864d]/25 text-[#b8864d] flex items-center justify-center text-[10px] font-bold shrink-0">
                {item.sourceName.charAt(0).toUpperCase()}
              </span>
            )}
            <span>{item.sourceName}</span>
          </span>
        </div>
      </a>

      <div className="lg:col-span-6 p-6 lg:p-8 flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-black/55 dark:text-stone-400 mb-3">
            <span className="px-2.5 py-0.5 rounded-full bg-[#b8864d]/15 text-[#9d6e3a] dark:text-[#e5b780] font-medium border border-[#b8864d]/25">
              {t('discover.featuredStory') || 'Featured'}
            </span>
            <span>{item.sourceDomain}</span>
            {publishedLabel && (
              <span className="inline-flex items-center gap-1">
                <Clock size={12} />
                {publishedLabel}
              </span>
            )}
          </div>

          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="block mb-3"
          >
            <h2 className="text-xl sm:text-2xl font-bold leading-snug text-black dark:text-stone-100 group-hover:text-[#9d6e3a] dark:group-hover:text-[#e5b780] transition-colors line-clamp-3">
              {item.title}
            </h2>
          </a>

          <p className="text-sm leading-relaxed text-black/65 dark:text-stone-400 line-clamp-4">
            {item.content}
          </p>
        </div>

        <div className="pt-5 mt-5 border-t border-light-200/70 dark:border-[#28221b] flex flex-wrap items-center gap-3">
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-black/80 dark:text-stone-200 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition"
          >
            <ExternalLink size={15} />
            <span>{t('discover.openArticle') || 'Open article'}</span>
          </a>

          <Link
            href={summaryHref}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] hover:brightness-110 transition shadow-sm"
          >
            <Sparkles size={15} />
            <span>{t('discover.summarizeInVane') || 'Summarize in Vane'}</span>
          </Link>
        </div>
      </div>
    </article>
  );
};

export default FeaturedArticleCard;
