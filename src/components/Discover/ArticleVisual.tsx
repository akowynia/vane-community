'use client';

import React, { useEffect, useState } from 'react';
import {
  Cpu,
  TrendingUp,
  Atom,
  Palette,
  Trophy,
  Film,
  Globe2,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export const getSafeHttpHref = (rawUrl?: string): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

export const formatSafeThumbnail = (thumbnail?: string): string => {
  const safe = getSafeHttpHref(thumbnail);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    if (
      parsed.hostname.includes('bing.net') ||
      parsed.hostname.includes('bing.com')
    ) {
      const id = parsed.searchParams.get('id');
      if (id) {
        return `${parsed.origin}${parsed.pathname}?id=${encodeURIComponent(id)}`;
      }
    }
    return safe;
  } catch {
    return '';
  }
};

const TOPIC_THEME: Record<
  string,
  { gradient: string; Icon: LucideIcon }
> = {
  tech: {
    gradient: 'from-amber-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: Cpu,
  },
  finance: {
    gradient: 'from-emerald-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: TrendingUp,
  },
  science: {
    gradient: 'from-sky-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: Atom,
  },
  culture: {
    gradient: 'from-rose-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: Palette,
  },
  sports: {
    gradient: 'from-orange-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: Trophy,
  },
  entertainment: {
    gradient: 'from-purple-500/20 via-[#b8864d]/15 to-stone-900/30',
    Icon: Film,
  },
  custom: {
    gradient: 'from-[#b8864d]/25 via-[#d4a373]/15 to-stone-900/30',
    Icon: Sparkles,
  },
  world: {
    gradient: 'from-[#b8864d]/20 via-stone-500/15 to-stone-900/30',
    Icon: Globe2,
  },
};

interface ArticleVisualProps {
  thumbnail?: string;
  title: string;
  topic: string;
  sourceDomain: string;
  className?: string;
  iconSize?: number;
}

const ArticleVisual = ({
  thumbnail,
  title,
  topic,
  sourceDomain,
  className,
  iconSize = 36,
}: ArticleVisualProps) => {
  const safeThumb = formatSafeThumbnail(thumbnail);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeThumb]);

  const theme = TOPIC_THEME[topic] || TOPIC_THEME.world;
  const FallbackIcon = theme.Icon;

  if (safeThumb && !imgFailed) {
    return (
      <img
        src={safeThumb}
        alt={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={cn(
          'w-full h-full object-cover transition-transform duration-500 group-hover:scale-105',
          className,
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        'w-full h-full flex flex-col items-center justify-center bg-gradient-to-br relative overflow-hidden select-none',
        theme.gradient,
        'bg-light-200/60 dark:bg-[#1b1612]',
        className,
      )}
    >
      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#b8864d_1px,transparent_1px)] [background-size:16px_16px]" />
      <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
        <div className="p-3 rounded-2xl bg-light-primary/70 dark:bg-[#14110e]/80 border border-[#b8864d]/30 text-[#b8864d] shadow-sm">
          <FallbackIcon size={iconSize} />
        </div>
        <span className="text-[11px] font-medium tracking-wide uppercase text-black/50 dark:text-stone-400 truncate max-w-[180px]">
          {sourceDomain}
        </span>
      </div>
    </div>
  );
};

export default ArticleVisual;
