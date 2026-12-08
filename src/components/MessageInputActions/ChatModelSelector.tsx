'use client';

import { Cpu, LayoutGrid, Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useMemo, useState } from 'react';
import { useChat } from '@/lib/hooks/useChat';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import {
  filterProviders,
  ModelLimitBadges,
  ModelPickerModal,
  ModelUsageSummaryBanner,
  orderProvidersBySelected,
  useModelSelectorStyle,
  useProvidersAndUsage,
} from './ModelPickerShared';

interface ModelSelectorProps {
  position?: 'top' | 'bottom';
  align?: 'left' | 'right';
}

const ModelSelector = ({
  position = 'bottom',
  align = 'right',
}: ModelSelectorProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectorStyle, setSelectorStyle] = useModelSelectorStyle();
  const { providers, isLoading, usageSummary, loadAll, refreshUsage } =
    useProvidersAndUsage({ lazy: false });
  const { t } = useTranslation();

  const { setChatModelProvider, chatModelProvider } = useChat();

  const orderedProviders = useMemo(
    () => orderProvidersBySelected(providers, chatModelProvider?.providerId),
    [providers, chatModelProvider?.providerId],
  );

  const filteredProviders = useMemo(
    () => filterProviders(orderedProviders, searchQuery),
    [orderedProviders, searchQuery],
  );

  const handleModelSelect = (providerId: string, modelKey: string) => {
    setChatModelProvider({ providerId, key: modelKey });
    localStorage.setItem('chatModelProviderId', providerId);
    localStorage.setItem('chatModelKey', modelKey);
  };

  const buttonTitle = chatModelProvider?.key
    ? `Model: ${chatModelProvider.key}`
    : t('chat.selectModel') || 'Select model';

  if (selectorStyle === 'modal') {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (providers.length === 0) {
              loadAll(true);
            } else {
              refreshUsage();
            }
            setIsModalOpen(true);
          }}
          title={buttonTitle}
          className="active:border-none hover:bg-light-200 hover:dark:bg-dark-200 p-2 rounded-lg focus:outline-none text-black/50 dark:text-white/50 active:scale-95 transition duration-200 hover:text-black dark:hover:text-white inline-flex items-center"
        >
          <Cpu size={16} className="text-sky-500" />
        </button>

        <ModelPickerModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          providers={providers}
          isLoading={isLoading}
          selectedProviderId={chatModelProvider?.providerId}
          selectedModelKey={chatModelProvider?.key}
          onSelectModel={handleModelSelect}
          usageSummary={usageSummary}
          onSwitchToDropdown={() => setSelectorStyle('dropdown')}
        />
      </>
    );
  }

  return (
    <Popover className="relative inline-flex items-center">
      {({ open, close }) => (
        <>
          <PopoverButton
            type="button"
            onClick={() => {
              if (!open) {
                if (providers.length === 0) {
                  loadAll(true);
                } else {
                  refreshUsage();
                }
              }
            }}
            title={buttonTitle}
            className="active:border-none hover:bg-light-200 hover:dark:bg-dark-200 p-2 rounded-lg focus:outline-none text-black/50 dark:text-white/50 active:scale-95 transition duration-200 hover:text-black dark:hover:text-white"
          >
            <Cpu size={16} className="text-sky-500" />
          </PopoverButton>
          <AnimatePresence>
            {open && (
              <PopoverPanel
                className={cn(
                  'absolute z-[60] w-[260px] sm:w-[300px] md:w-[330px]',
                  align === 'left' ? 'left-0' : 'right-0',
                  position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
                )}
                static
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.1, ease: 'easeOut' }}
                  className={cn(
                    'bg-light-primary dark:bg-dark-primary max-h-[340px] sm:max-w-none border rounded-lg border-light-200 dark:border-dark-200 w-full flex flex-col shadow-xl overflow-hidden',
                    position === 'top'
                      ? align === 'left'
                        ? 'origin-bottom-left'
                        : 'origin-bottom-right'
                      : align === 'left'
                        ? 'origin-top-left'
                        : 'origin-top-right',
                  )}
                >
                  <ModelUsageSummaryBanner
                    usageSummary={usageSummary}
                    compact={true}
                  />

                  <div className="p-2 border-b border-light-200 dark:border-dark-200 flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-white/40"
                      />
                      <input
                        type="text"
                        placeholder={t('chat.searchModels')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 bg-light-secondary dark:bg-dark-secondary rounded-lg placeholder:text-xs placeholder:-translate-y-[1.5px] text-xs text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 focus:outline-none border border-transparent transition duration-200"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        setSelectorStyle('modal');
                        setIsModalOpen(true);
                      }}
                      title={
                        t('settings.switchToModalView') ||
                        'Open in modal view'
                      }
                      className="p-2 rounded-lg bg-light-secondary dark:bg-dark-secondary text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white hover:bg-light-200 dark:hover:bg-dark-200 transition shrink-0"
                    >
                      <LayoutGrid size={15} />
                    </button>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto">
                    {isLoading ? (
                      <div className="flex items-center justify-center py-16">
                        <Loader2
                          className="animate-spin text-black/40 dark:text-white/40"
                          size={24}
                        />
                      </div>
                    ) : filteredProviders.length === 0 ? (
                      <div className="text-center py-16 px-4 text-black/60 dark:text-white/60 text-sm">
                        {searchQuery
                          ? t('chat.noModelsFound')
                          : t('chat.noChatModelsConfigured')}
                      </div>
                    ) : (
                      <div className="flex flex-col">
                        {filteredProviders.map((provider, providerIndex) => (
                          <div key={provider.id}>
                            <div className="px-4 py-2.5 sticky top-0 bg-light-primary dark:bg-dark-primary border-b border-light-200/50 dark:border-dark-200/50">
                              <p className="text-xs text-black/50 dark:text-white/50 uppercase tracking-wider">
                                {provider.name}
                              </p>
                            </div>

                            <div className="flex flex-col px-2 py-2 space-y-0.5">
                              {provider.chatModels.map((model) =>
                                model && model.key ? (
                                  <button
                                    key={model.key}
                                    onClick={() => {
                                      handleModelSelect(provider.id, model.key);
                                      close();
                                    }}
                                    type="button"
                                    title={model.name || model.key}
                                    className={cn(
                                      'px-3 py-2 flex flex-col items-start text-start duration-200 cursor-pointer transition rounded-lg group w-full',
                                      chatModelProvider?.providerId ===
                                        provider.id &&
                                        chatModelProvider?.key === model.key
                                        ? 'bg-light-secondary dark:bg-dark-secondary'
                                        : 'hover:bg-light-secondary dark:hover:bg-dark-secondary',
                                    )}
                                  >
                                    <div className="flex items-center space-x-2.5 min-w-0 w-full">
                                      <Cpu
                                        size={15}
                                        className={cn(
                                          'shrink-0',
                                          chatModelProvider?.providerId ===
                                            provider.id &&
                                            chatModelProvider?.key === model.key
                                            ? 'text-sky-500'
                                            : 'text-black/50 dark:text-white/50 group-hover:text-black/70 group-hover:dark:text-white/70',
                                        )}
                                      />
                                      <p
                                        className={cn(
                                          'text-xs truncate',
                                          chatModelProvider?.providerId ===
                                            provider.id &&
                                            chatModelProvider?.key === model.key
                                            ? 'text-sky-500 font-medium'
                                            : 'text-black/70 dark:text-white/70 group-hover:text-black dark:group-hover:text-white',
                                        )}
                                      >
                                        {model.name || model.key}
                                      </p>
                                    </div>
                                    <div className="pl-[25px] w-full">
                                      <ModelLimitBadges
                                        modelKey={model.key}
                                        usageSummary={usageSummary}
                                        variant="compact"
                                      />
                                    </div>
                                  </button>
                                ) : null,
                              )}
                            </div>

                            {providerIndex < filteredProviders.length - 1 && (
                              <div className="h-px bg-light-200 dark:bg-dark-200" />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              </PopoverPanel>
            )}
          </AnimatePresence>
        </>
      )}
    </Popover>
  );
};

export default ModelSelector;
