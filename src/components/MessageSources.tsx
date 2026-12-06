/* eslint-disable @next/next/no-img-element */
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from '@headlessui/react';
import { File } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Chunk } from '@/lib/types';
import { useTranslation } from '@/lib/i18n';
import { getGoogleFaviconUrl } from '@/lib/utils';

interface MessageSourcesProps {
  sources: Chunk[];
  hoveredSourceIndex?: number | null;
  onHoverSource?: (index: number | null) => void;
}

const MessageSources = ({
  sources,
  hoveredSourceIndex,
  onHoverSource,
}: MessageSourcesProps) => {
  const { t } = useTranslation();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const closeModal = () => {
    setIsDialogOpen(false);
    document.body.classList.remove('overflow-hidden-scrollable');
  };

  const openModal = () => {
    setIsDialogOpen(true);
    document.body.classList.add('overflow-hidden-scrollable');
  };

  const getUrl = (source: Chunk) => source?.metadata?.url || '';
  const getTitle = (source: Chunk) => source?.metadata?.title || 'Untitled';
  const formatDomain = (url: string) => {
    if (!url) return '';
    return url.replace(/.+\/\/|www.|\..+/g, '');
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {sources.slice(0, 3).map((source, i) => {
        const sourceNumber = i + 1;
        const isHovered =
          hoveredSourceIndex !== null &&
          hoveredSourceIndex !== undefined &&
          hoveredSourceIndex === sourceNumber;
        const url = getUrl(source);
        const title = getTitle(source);
        const scraperEngine = source?.metadata?.scraperEngine;
        const searchEngine = source?.metadata?.searchEngine;
        const isMcp = scraperEngine && scraperEngine.includes('(MCP)');
        const isFirecrawl =
          scraperEngine && scraperEngine.includes('Firecrawl');
        const isFile =
          !url ||
          url.includes('file_id://') ||
          url === 'File' ||
          !url.startsWith('http');

        const cardContent = (
          <>
            <div className="flex items-start justify-between gap-1 w-full">
              <p className="dark:text-white text-xs overflow-hidden whitespace-nowrap text-ellipsis flex-1">
                {title}
              </p>
              {isMcp ? (
                <span
                  className={`shrink-0 inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9px] font-semibold ${
                    isFirecrawl
                      ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                  }`}
                >
                  {isFirecrawl ? '🔥' : '⚡'}{' '}
                  {isFirecrawl ? 'Firecrawl' : 'Crawl4AI'}
                </span>
              ) : searchEngine ? (
                <span className="shrink-0 px-1 py-0.2 rounded text-[8.5px] font-mono bg-light-200 dark:bg-dark-200 text-black/60 dark:text-white/60">
                  {searchEngine}
                </span>
              ) : null}
            </div>
            <div className="flex flex-row items-center justify-between">
              <div className="flex flex-row items-center space-x-1">
                {isFile || !getGoogleFaviconUrl(url) ? (
                  <div className="bg-dark-200 hover:bg-dark-100 transition duration-200 flex items-center justify-center w-6 h-6 rounded-full">
                    <File size={12} className="text-white/70" />
                  </div>
                ) : (
                  <img
                    src={getGoogleFaviconUrl(url)}
                    width={16}
                    height={16}
                    alt="favicon"
                    className="rounded-lg h-4 w-4"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <p className="text-xs text-black/50 dark:text-white/50 overflow-hidden whitespace-nowrap text-ellipsis">
                  {isFile ? t('chat.uploadedFile') : formatDomain(url)}
                </p>
              </div>
              <div className="flex flex-row items-center space-x-1 text-black/50 dark:text-white/50 text-xs">
                <div className="bg-black/50 dark:bg-white/50 h-[4px] w-[4px] rounded-full" />
                <span
                  className={`inline-flex items-center justify-center rounded px-1 text-[11px] transition-colors ${
                    isHovered
                      ? 'bg-amber-500 text-stone-950 font-bold'
                      : 'text-black/50 dark:text-white/50'
                  }`}
                >
                  {sourceNumber}
                </span>
              </div>
            </div>
          </>
        );

        const cardClasses = `rounded-lg p-3 flex flex-col space-y-2 font-medium transition-all duration-200 ${
          isHovered
            ? 'bg-amber-500/15 dark:bg-amber-400/15 border border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/60 shadow-md scale-[1.02]'
            : 'bg-light-100 hover:bg-light-200 dark:bg-dark-100 dark:hover:bg-dark-200 border border-transparent'
        }`;

        if (isFile) {
          return (
            <div
              className={`${cardClasses} cursor-default`}
              key={i}
              onMouseEnter={() => onHoverSource?.(sourceNumber)}
              onMouseLeave={() => onHoverSource?.(null)}
            >
              {cardContent}
            </div>
          );
        }

        return (
          <a
            className={cardClasses}
            key={i}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onMouseEnter={() => onHoverSource?.(sourceNumber)}
            onMouseLeave={() => onHoverSource?.(null)}
          >
            {cardContent}
          </a>
        );
      })}
      {sources.length > 3 && (
        <button
          onClick={openModal}
          className="bg-light-100 hover:bg-light-200 dark:bg-dark-100 dark:hover:bg-dark-200 transition duration-200 rounded-lg p-3 flex flex-col space-y-2 font-medium"
        >
          <div className="flex flex-row items-center space-x-1">
            {sources.slice(3, 6).map((source, i) => {
              const url = getUrl(source);
              const isFile = url.includes('file_id://') || url === 'File';
              const faviconSrc = getGoogleFaviconUrl(url);
              return isFile || !faviconSrc ? (
                <div
                  key={i}
                  className="bg-dark-200 hover:bg-dark-100 transition duration-200 flex items-center justify-center w-6 h-6 rounded-full"
                >
                  <File size={12} className="text-white/70" />
                </div>
              ) : (
                <img
                  key={i}
                  src={faviconSrc}
                  width={16}
                  height={16}
                  alt="favicon"
                  className="rounded-lg h-4 w-4"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              );
            })}
          </div>
          <p className="text-xs text-black/50 dark:text-white/50">
            {t('chat.viewMoreSources', { count: sources.length - 3 })}
          </p>
        </button>
      )}
      <Transition appear show={isDialogOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={closeModal}>
          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <TransitionChild
                as={Fragment}
                enter="ease-out duration-200"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-100"
                leaveFrom="opacity-100 scale-200"
                leaveTo="opacity-0 scale-95"
              >
                <DialogPanel className="w-full max-w-md transform rounded-2xl bg-light-secondary dark:bg-dark-secondary border border-light-200 dark:border-dark-200 p-6 text-left align-middle shadow-xl transition-all">
                  <DialogTitle className="text-lg font-medium leading-6 dark:text-white">
                    {t('chat.sources')}
                  </DialogTitle>
                  <div className="grid grid-cols-2 gap-2 overflow-auto max-h-[300px] mt-2 pr-2">
                    {sources.map((source, i) => {
                      const sourceNumber = i + 1;
                      const isHovered =
                        hoveredSourceIndex !== null &&
                        hoveredSourceIndex !== undefined &&
                        hoveredSourceIndex === sourceNumber;
                      const url = getUrl(source);
                      const title = getTitle(source);
                      const scraperEngine = source?.metadata?.scraperEngine;
                      const searchEngine = source?.metadata?.searchEngine;
                      const isMcp =
                        scraperEngine && scraperEngine.includes('(MCP)');
                      const isFirecrawl =
                        scraperEngine && scraperEngine.includes('Firecrawl');
                      const isFile =
                        !url ||
                        url.includes('file_id://') ||
                        url === 'File' ||
                        !url.startsWith('http');

                      const modalItemContent = (
                        <>
                          <div className="flex items-start justify-between gap-1 w-full">
                            <p className="dark:text-white text-xs overflow-hidden whitespace-nowrap text-ellipsis flex-1">
                              {title}
                            </p>
                            {isMcp ? (
                              <span
                                className={`shrink-0 inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9px] font-semibold ${
                                  isFirecrawl
                                    ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                }`}
                              >
                                {isFirecrawl ? '🔥' : '⚡'}{' '}
                                {isFirecrawl ? 'Firecrawl' : 'Crawl4AI'}
                              </span>
                            ) : searchEngine ? (
                              <span className="shrink-0 px-1 py-0.2 rounded text-[8.5px] font-mono bg-light-200 dark:bg-dark-200 text-black/60 dark:text-white/60">
                                {searchEngine}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-row items-center justify-between">
                            <div className="flex flex-row items-center space-x-1">
                              {isFile || !getGoogleFaviconUrl(url) ? (
                                <div className="bg-dark-200 hover:bg-dark-100 transition duration-200 flex items-center justify-center w-6 h-6 rounded-full">
                                  <File size={12} className="text-white/70" />
                                </div>
                              ) : (
                                <img
                                  src={getGoogleFaviconUrl(url)}
                                  width={16}
                                  height={16}
                                  alt="favicon"
                                  className="rounded-lg h-4 w-4"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              )}
                              <p className="text-xs text-black/50 dark:text-white/50 overflow-hidden whitespace-nowrap text-ellipsis">
                                {isFile
                                  ? t('chat.uploadedFile')
                                  : formatDomain(url)}
                              </p>
                            </div>
                            <div className="flex flex-row items-center space-x-1 text-black/50 dark:text-white/50 text-xs">
                              <div className="bg-black/50 dark:bg-white/50 h-[4px] w-[4px] rounded-full" />
                              <span
                                className={`inline-flex items-center justify-center rounded px-1 text-[11px] transition-colors ${
                                  isHovered
                                    ? 'bg-amber-500 text-stone-950 font-bold'
                                    : 'text-black/50 dark:text-white/50'
                                }`}
                              >
                                {sourceNumber}
                              </span>
                            </div>
                          </div>
                        </>
                      );

                      const modalItemClasses = `border rounded-lg p-3 flex flex-col space-y-2 font-medium transition-all duration-200 ${
                        isHovered
                          ? 'bg-amber-500/20 dark:bg-amber-400/20 border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/70 shadow-md scale-[1.02]'
                          : 'bg-light-secondary hover:bg-light-200 dark:bg-dark-secondary dark:hover:bg-dark-200 border-light-200 dark:border-dark-200'
                      }`;

                      if (isFile) {
                        return (
                          <div
                            className={`${modalItemClasses} cursor-default`}
                            key={i}
                            onMouseEnter={() => onHoverSource?.(sourceNumber)}
                            onMouseLeave={() => onHoverSource?.(null)}
                          >
                            {modalItemContent}
                          </div>
                        );
                      }

                      return (
                        <a
                          className={modalItemClasses}
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onMouseEnter={() => onHoverSource?.(sourceNumber)}
                          onMouseLeave={() => onHoverSource?.(null)}
                        >
                          {modalItemContent}
                        </a>
                      );
                    })}
                  </div>
                </DialogPanel>
              </TransitionChild>
            </div>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
};

export default MessageSources;
