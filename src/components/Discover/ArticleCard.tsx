'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Sparkles, Clock } from 'lucide-react';
import { DiscoverArticle } from '@/lib/discover/types';
import { useTranslation } from '@/lib/i18n';
import { formatTimeDifference } from '@/lib/utils';
import ArticleVisual, { getSafeHttpHref } from './ArticleVisual';

interface ArticleCardProps {
  item: DiscoverArticle;
  showSearchBadge?: boolean;
}

const ArticleCard = ({ item, showSearchBadge = false }: ArticleCardProps) => {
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
    <article className="group flex flex-col h-full rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/75 dark:bg-[#14110e]/90 hover:border-[#b8864d]/50 transition-all duration-200 overflow-hidden shadow-sm hover:shadow-md">
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="relative aspect-video w-full overflow-hidden bg-light-200/40 dark:bg-[#1b1612] block shrink-0"
      >
        <ArticleVisual
          thumbnail={item.thumbnail}
          title={item.title}
          topic={item.topic}
          sourceDomain={item.sourceDomain}
        />

        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-light-primary/90 dark:bg-[#0c0a09]/85 backdrop-blur-md text-black/85 dark:text-stone-200 border border-light-200/70 dark:border-[#3d342a]/80 shadow-sm max-w-[70%]">
            {item.sourceFavicon && !faviconError ? (
              <img
                src={item.sourceFavicon}
                alt=""
                onError={() => setFaviconError(true)}
                className="w-3.5 h-3.5 rounded-sm shrink-0"
              />
            ) : (
              <span className="w-3.5 h-3.5 rounded-sm bg-[#b8864d]/25 text-[#b8864d] flex items-center justify-center text-[9px] font-bold shrink-0">
                {item.sourceName.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="truncate">{item.sourceName}</span>
          </span>

          {showSearchBadge && item.matchedSearchLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#b8864d]/90 text-[#0c0a09] shadow-sm max-w-[45%] truncate">
              <Sparkles size={10} className="shrink-0" />
              <span className="truncate">{item.matchedSearchLabel}</span>
            </span>
          )}
        </div>
      </a>

      <div className="flex flex-col flex-1 p-4">
        <div className="flex items-center justify-between gap-2 text-[11px] text-black/50 dark:text-stone-400 mb-2">
          <span className="truncate font-medium">{item.sourceDomain}</span>
          {publishedLabel && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Clock size={11} />
              {publishedLabel}
            </span>
          )}
        </div>

        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="block mb-2"
        >
          <h3 className="font-semibold text-[15px] leading-snug line-clamp-2 text-black dark:text-stone-100 group-hover:text-[#9d6e3a] dark:group-hover:text-[#e5b780] transition-colors">
            {item.title}
          </h3>
        </a>

        <p className="text-xs leading-relaxed text-black/65 dark:text-stone-400 line-clamp-3 mb-4 flex-1">
          {item.content}
        </p>

        <div className="pt-3 border-t border-light-200/70 dark:border-[#28221b] flex items-center justify-between gap-2">
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-black/75 dark:text-stone-300 hover:text-black dark:hover:text-white bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition"
          >
            <ExternalLink size={13} />
            <span>{t('discover.openArticle') || 'Open article'}</span>
          </a>

          <Link
            href={summaryHref}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#b8864d]/15 hover:bg-[#b8864d]/25 text-[#9d6e3a] dark:text-[#e5b780] border border-[#b8864d]/30 transition"
          >
            <Sparkles size={13} />
            <span>{t('discover.summarizeInVane') || 'Summarize'}</span>
          </Link>
        </div>
      </div>
    </article>
  );
};

export default ArticleCard;
