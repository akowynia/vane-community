'use client';

import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import EmptyChatMessageInput from './EmptyChatMessageInput';
import WeatherWidget from './WeatherWidget';
import NewsArticleWidget from './NewsArticleWidget';
import ClockWidget from './HomeWidgets/ClockWidget';
import QuickPromptsWidget from './HomeWidgets/QuickPromptsWidget';
import MarketsWidget from './HomeWidgets/MarketsWidget';
import RecentChatsWidget from './HomeWidgets/RecentChatsWidget';
import HomeWidgetsModal from './HomeWidgets/HomeWidgetsModal';
import SettingsButtonMobile from '@/components/Settings/SettingsButtonMobile';
import { useTranslation } from '@/lib/i18n';
import {
  ClockWidgetSettings,
  ClockWidgetVariant,
  HomeWidgetConfigItem,
  HomeWidgetsLayoutConfig,
  HomeWidgetType,
  HomeWidgetVariant,
  loadHomeWidgetsConfig,
  MarketsWidgetSettings,
  MarketsWidgetVariant,
  NewsWidgetSettings,
  NewsWidgetVariant,
  QuickPromptsWidgetSettings,
  QuickPromptsWidgetVariant,
  RecentChatsWidgetSettings,
  RecentChatsWidgetVariant,
  saveHomeWidgetsConfig,
  WeatherWidgetSettings,
  WeatherWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import CompassBackground from './CompassBackground';

const EmptyChat = () => {
  const { t } = useTranslation();
  const [widgetsConfig, setWidgetsConfig] =
    useState<HomeWidgetsLayoutConfig | null>(null);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [focusedWidget, setFocusedWidget] = useState<HomeWidgetType | null>(
    null,
  );

  useEffect(() => {
    const updateWidgets = () => {
      setWidgetsConfig(loadHomeWidgetsConfig());
    };

    updateWidgets();

    window.addEventListener('client-config-changed', updateWidgets);
    window.addEventListener('storage', updateWidgets);

    return () => {
      window.removeEventListener('client-config-changed', updateWidgets);
      window.removeEventListener('storage', updateWidgets);
    };
  }, []);

  const handleChangeVariant = (
    type: HomeWidgetType,
    variant: HomeWidgetVariant,
  ) => {
    if (!widgetsConfig) return;
    const next: HomeWidgetsLayoutConfig = {
      ...widgetsConfig,
      items: widgetsConfig.items.map((item) =>
        item.type === type ? { ...item, variant } : item,
      ),
    };
    setWidgetsConfig(next);
    saveHomeWidgetsConfig(next);
  };

  const handleHideWidget = (type: HomeWidgetType) => {
    if (!widgetsConfig) return;
    const next: HomeWidgetsLayoutConfig = {
      ...widgetsConfig,
      items: widgetsConfig.items.map((item) =>
        item.type === type ? { ...item, enabled: false } : item,
      ),
    };
    setWidgetsConfig(next);
    saveHomeWidgetsConfig(next);
  };

  const openWidgetSettings = (type: HomeWidgetType | null) => {
    setFocusedWidget(type);
    setIsCustomizerOpen(true);
  };

  const enabledWidgets = widgetsConfig
    ? widgetsConfig.items.filter((item) => item.enabled)
    : [];
  const columns = widgetsConfig?.columns ?? 2;

  const gridColsClass =
    columns === 1
      ? 'grid-cols-1'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';

  const renderWidget = (item: HomeWidgetConfigItem) => {
    const commonProps = {
      onChangeVariant: (v: HomeWidgetVariant) =>
        handleChangeVariant(item.type, v),
      onOpenSettings: () => openWidgetSettings(item.type),
      onHide: () => handleHideWidget(item.type),
    };

    switch (item.type) {
      case 'weather':
        return (
          <WeatherWidget
            variant={item.variant as WeatherWidgetVariant}
            settings={item.settings as WeatherWidgetSettings}
            {...commonProps}
          />
        );
      case 'news':
        return (
          <NewsArticleWidget
            variant={item.variant as NewsWidgetVariant}
            settings={item.settings as NewsWidgetSettings}
            {...commonProps}
          />
        );
      case 'clock':
        return (
          <ClockWidget
            variant={item.variant as ClockWidgetVariant}
            settings={item.settings as ClockWidgetSettings}
            {...commonProps}
          />
        );
      case 'quick-prompts':
        return (
          <QuickPromptsWidget
            variant={item.variant as QuickPromptsWidgetVariant}
            settings={item.settings as QuickPromptsWidgetSettings}
            {...commonProps}
          />
        );
      case 'markets':
        return (
          <MarketsWidget
            variant={item.variant as MarketsWidgetVariant}
            settings={item.settings as MarketsWidgetSettings}
            {...commonProps}
          />
        );
      case 'recent-chats':
        return (
          <RecentChatsWidget
            variant={item.variant as RecentChatsWidgetVariant}
            settings={item.settings as RecentChatsWidgetSettings}
            {...commonProps}
          />
        );
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-center items-center overflow-hidden">
      {/* Nautical Compass Rose & Celestial Glow in background */}
      <CompassBackground />

      {/* Mobile settings button */}
      <div className="absolute w-full flex flex-row items-center justify-end pr-5 pt-5 top-0 right-0 z-20 lg:hidden">
        <SettingsButtonMobile />
      </div>

      <div
        className={`relative z-10 flex flex-col items-center justify-center w-full ${
          columns === 3 ? 'max-w-4xl' : 'max-w-2xl'
        } mx-auto px-4 py-8 space-y-6 transition-all duration-200`}
      >
        <div className="flex flex-col items-center justify-center w-full max-w-2xl space-y-6 relative z-30">
          <h2 className="text-black/85 dark:text-stone-100 text-3xl sm:text-4xl md:text-5xl font-light tracking-tight text-center drop-shadow-sm">
            {t('chat.researchBeginsHere')}
          </h2>
          <div className="w-full relative z-30">
            <EmptyChatMessageInput />
          </div>
        </div>

        {widgetsConfig && (
          <div className="w-full space-y-3 relative z-10">
            {enabledWidgets.length > 0 && (
              <div className={`grid ${gridColsClass} gap-4 w-full pt-1`}>
                {enabledWidgets.map((item) => (
                  <div
                    key={item.id}
                    className={
                      columns > 1 && item.span === 2
                        ? 'w-full sm:col-span-2'
                        : 'w-full'
                    }
                  >
                    {renderWidget(item)}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => openWidgetSettings(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-200/80 dark:border-[#28221b] bg-light-secondary/70 dark:bg-[#161412]/70 hover:border-light-300 dark:hover:border-[#3d342a] text-[11px] font-medium text-black/55 dark:text-stone-400 hover:text-black dark:hover:text-stone-200 transition"
              >
                <SlidersHorizontal size={12} />
                <span>
                  {t('widgets.customizeWidgets') || 'Customize widgets'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <HomeWidgetsModal
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        initialFocusWidget={focusedWidget}
      />
    </div>
  );
};

export default EmptyChat;
