'use client';

import React from 'react';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  DEFAULT_QUICK_PROMPTS,
  HomeWidgetVariant,
  QuickPromptsWidgetSettings,
  QuickPromptsWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './WidgetCardShell';

interface QuickPromptsWidgetProps {
  variant?: QuickPromptsWidgetVariant;
  settings?: QuickPromptsWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const QuickPromptsWidget: React.FC<QuickPromptsWidgetProps> = ({
  variant = 'cards',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}) => {
  const { t } = useTranslation();

  const items =
    settings?.items && settings.items.length > 0
      ? settings.items
      : DEFAULT_QUICK_PROMPTS;

  const handleSelectPrompt = (prompt: string) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('vane-prefill-query', { detail: { text: prompt } }),
    );
  };

  return (
    <WidgetCardShell
      type="quick-prompts"
      title={t('widgets.quickPromptsTitle') || 'Quick Prompts'}
      variant={variant}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className="min-h-[104px]"
    >
      {variant === 'pills' ? (
        <div className="flex flex-wrap gap-1.5 py-0.5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectPrompt(item.prompt)}
              title={item.prompt}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-light-200 dark:border-[#2e2720] bg-light-primary/70 dark:bg-[#1d1915]/80 hover:border-bronze-500/60 text-xs font-medium text-black/80 dark:text-stone-200 transition active:scale-95"
            >
              <Sparkles size={11} className="text-bronze-500 shrink-0" />
              <span className="truncate max-w-[160px]">{item.label}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {items.slice(0, 4).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectPrompt(item.prompt)}
              className="group flex items-start justify-between gap-2 text-left p-2 rounded-xl border border-light-200/80 dark:border-[#28221b] bg-light-primary/60 dark:bg-[#1a1714]/70 hover:border-bronze-500/50 transition"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-black/85 dark:text-stone-200 truncate">
                  {item.label}
                </div>
                <div className="text-[11px] text-black/50 dark:text-stone-400 truncate mt-0.5">
                  {item.prompt}
                </div>
              </div>
              <ArrowUpRight
                size={13}
                className="text-black/30 dark:text-stone-500 group-hover:text-bronze-500 shrink-0 mt-0.5 transition-colors"
              />
            </button>
          ))}
        </div>
      )}
    </WidgetCardShell>
  );
};

export default QuickPromptsWidget;
