'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  MoreVertical,
  RefreshCw,
  SlidersHorizontal,
  EyeOff,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  HomeWidgetType,
  HomeWidgetVariant,
  WIDGET_VARIANTS,
} from '@/lib/widgets/homeWidgets';

interface WidgetCardShellProps {
  type: HomeWidgetType;
  title: string;
  variant: HomeWidgetVariant;
  badge?: string;
  loading?: boolean;
  onRefresh?: () => void;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
  className?: string;
  children: React.ReactNode;
}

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

const WidgetCardShell: React.FC<WidgetCardShellProps> = ({
  type,
  title,
  variant,
  badge,
  loading = false,
  onRefresh,
  onChangeVariant,
  onOpenSettings,
  onHide,
  className,
  children,
}) => {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const availableVariants = WIDGET_VARIANTS[type] || [];

  return (
    <div
      className={cn(
        'relative bg-light-secondary/90 dark:bg-[#161412]/85 backdrop-blur-md rounded-2xl border border-light-200 dark:border-[#28221b] shadow-lg shadow-black/15 hover:border-light-300 dark:hover:border-[#3d342a] p-4 flex flex-col justify-between w-full transition duration-200',
        className,
      )}
    >
      <div className="flex flex-row items-center justify-between text-xs text-black/60 dark:text-stone-400 font-medium mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate">{title}</span>
          {badge && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-light-200/70 dark:bg-dark-200/80 text-black/60 dark:text-stone-300 truncate max-w-[110px]">
              {badge}
            </span>
          )}
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label={t('widgets.widgetActions') || 'Widget options'}
            className="text-black/40 dark:text-stone-500 hover:text-black dark:hover:text-stone-300 transition p-0.5 rounded-md hover:bg-light-200/60 dark:hover:bg-dark-200/60"
          >
            <MoreVertical size={14} />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="absolute right-0 mt-1 w-44 rounded-xl border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-100 shadow-xl py-1.5 z-50 text-xs"
            >
              {onRefresh && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRefresh();
                  }}
                  disabled={loading}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-black/80 dark:text-stone-200 hover:bg-light-200/70 dark:hover:bg-dark-200/70 disabled:opacity-50"
                >
                  <RefreshCw
                    size={12}
                    className={loading ? 'animate-spin' : ''}
                  />
                  <span>{t('widgets.refresh') || 'Refresh'}</span>
                </button>
              )}

              {onChangeVariant && availableVariants.length > 1 && (
                <div className="my-1 border-t border-light-200/70 dark:border-dark-200 pt-1">
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-black/45 dark:text-stone-500 font-semibold">
                    {t('widgets.variantLabel') || 'Variant'}
                  </div>
                  {availableVariants.map((v) => {
                    const labelKey = VARIANT_LABEL_KEYS[v];
                    const label = labelKey ? t(labelKey as any) || v : v;
                    const active = v === variant;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onChangeVariant(v);
                        }}
                        className="w-full flex items-center justify-between px-3 py-1 text-left text-black/80 dark:text-stone-200 hover:bg-light-200/70 dark:hover:bg-dark-200/70"
                      >
                        <span>{label}</span>
                        {active && (
                          <Check size={12} className="text-bronze-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {(onOpenSettings || onHide) && (
                <div className="mt-1 border-t border-light-200/70 dark:border-dark-200 pt-1">
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-black/80 dark:text-stone-200 hover:bg-light-200/70 dark:hover:bg-dark-200/70"
                    >
                      <SlidersHorizontal size={12} />
                      <span>{t('widgets.configure') || 'Configure'}</span>
                    </button>
                  )}
                  {onHide && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onHide();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-red-600 dark:text-red-400 hover:bg-red-500/10"
                    >
                      <EyeOff size={12} />
                      <span>{t('widgets.hide') || 'Hide widget'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between min-h-0">
        {children}
      </div>
    </div>
  );
};

export default WidgetCardShell;
