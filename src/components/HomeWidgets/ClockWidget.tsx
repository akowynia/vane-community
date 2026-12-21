'use client';

import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  ClockWidgetSettings,
  ClockWidgetVariant,
  HomeWidgetVariant,
  isValidTimezone,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './WidgetCardShell';

interface ClockWidgetProps {
  variant?: ClockWidgetVariant;
  settings?: ClockWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const formatZoneShortLabel = (tz: string): string => {
  if (tz === 'UTC') return 'UTC';
  const parts = tz.split('/');
  return parts[parts.length - 1].replace(/_/g, ' ');
};

const ClockWidget: React.FC<ClockWidgetProps> = ({
  variant = 'digital',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}) => {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  const hour12 = settings?.hour12 ?? false;
  const showSeconds = settings?.showSeconds ?? false;
  const timezones =
    settings?.timezones && settings.timezones.length > 0
      ? settings.timezones.filter((tz) => isValidTimezone(tz)).slice(0, 3)
      : ['UTC', 'America/New_York', 'Asia/Tokyo'];

  useEffect(() => {
    setMounted(true);
    setNow(new Date());
    const intervalMs = showSeconds ? 1000 : 15000;
    const timer = setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [showSeconds]);

  const timeFormatter = (tz?: string) => {
    try {
      return new Intl.DateTimeFormat(locale || undefined, {
        hour: '2-digit',
        minute: '2-digit',
        ...(showSeconds ? { second: '2-digit' } : {}),
        hour12,
        ...(tz ? { timeZone: tz } : {}),
      }).format(now);
    } catch {
      return '--:--';
    }
  };

  const dateText = (() => {
    if (!mounted) return '';
    try {
      return new Intl.DateTimeFormat(locale || undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(now);
    } catch {
      return '';
    }
  })();

  const localZone = (() => {
    if (!mounted) return '';
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  return (
    <WidgetCardShell
      type="clock"
      title={t('widgets.clockTitle') || 'Clock'}
      variant={variant}
      badge={variant === 'world' ? undefined : localZone || undefined}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className={variant === 'minimal' ? 'min-h-[86px]' : 'min-h-[128px]'}
    >
      {!mounted ? (
        <div className="animate-pulse flex flex-col justify-between h-full">
          <div className="h-7 w-28 rounded bg-light-200 dark:bg-[#25201a]" />
          <div className="h-3 w-24 rounded bg-light-200 dark:bg-[#25201a] mt-3" />
        </div>
      ) : variant === 'minimal' ? (
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="flex items-center gap-2.5">
            <Clock size={16} className="text-black/45 dark:text-stone-400" />
            <span className="text-2xl font-light tracking-tight tabular-nums text-black dark:text-stone-100">
              {timeFormatter()}
            </span>
          </div>
          <span className="text-xs text-black/60 dark:text-stone-400 font-medium capitalize">
            {dateText}
          </span>
        </div>
      ) : variant === 'world' ? (
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-light tracking-tight tabular-nums text-black dark:text-stone-100">
              {timeFormatter()}
            </span>
            <span className="text-[11px] text-black/55 dark:text-stone-400 capitalize">
              {dateText}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-200/50 dark:border-[#28221b]/60">
            {timezones.map((tz) => (
              <div key={tz} className="min-w-0">
                <div className="text-[10px] text-black/50 dark:text-stone-500 truncate">
                  {formatZoneShortLabel(tz)}
                </div>
                <div className="text-xs font-medium tabular-nums text-black/85 dark:text-stone-200">
                  {timeFormatter(tz)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col justify-between h-full">
          <div className="flex items-center justify-between my-0.5">
            <span className="text-3xl font-light tracking-tight tabular-nums text-black dark:text-stone-100">
              {timeFormatter()}
            </span>
            <Clock size={18} className="text-black/35 dark:text-stone-500" />
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-light-200/50 dark:border-[#28221b]/60 text-[11px] text-black/50 dark:text-stone-400 font-medium">
            <span className="capitalize">{dateText}</span>
            <span>{hour12 ? '12H' : '24H'}</span>
          </div>
        </div>
      )}
    </WidgetCardShell>
  );
};

export default ClockWidget;
