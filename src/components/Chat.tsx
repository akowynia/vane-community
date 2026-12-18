'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { PanelLeftOpen, Files } from 'lucide-react';
import MessageInput from './MessageInput';
import MessageBox from './MessageBox';
import MessageBoxLoading from './MessageBoxLoading';
import ChatArtifactsPanel from './Artifacts/ChatArtifactsPanel';
import { useChat } from '@/lib/hooks/useChat';
import { useTranslation } from '@/lib/i18n';

const Chat = () => {
  const {
    sections,
    loading,
    messageAppeared,
    messages,
    artifactsBetaEnabled,
    artifacts,
    artifactsPanelOpen,
    setArtifactsPanelOpen,
  } = useChat();
  const { t } = useTranslation();

  const [dividerWidth, setDividerWidth] = useState(0);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const messageEnd = useRef<HTMLDivElement | null>(null);
  const lastScrolledRef = useRef<number>(0);

  useEffect(() => {
    const updateDividerWidth = () => {
      if (dividerRef.current) {
        setDividerWidth(dividerRef.current.offsetWidth);
      }
    };

    updateDividerWidth();

    const resizeObserver = new ResizeObserver(() => {
      updateDividerWidth();
    });

    const currentRef = dividerRef.current;
    if (currentRef) {
      resizeObserver.observe(currentRef);
    }

    window.addEventListener('resize', updateDividerWidth);

    return () => {
      if (currentRef) {
        resizeObserver.unobserve(currentRef);
      }
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateDividerWidth);
    };
  }, [sections.length, artifactsPanelOpen]);

  useEffect(() => {
    const scroll = () => {
      messageEnd.current?.scrollIntoView({ behavior: 'auto' });
    };

    if (messages.length === 1 && messages[0]?.query) {
      document.title = `${messages[0].query.substring(0, 30)} - Vane-Community`;
    }

    if (sections.length > lastScrolledRef.current) {
      scroll();
      lastScrolledRef.current = sections.length;
    }
  }, [messages, sections.length]);

  return (
    <div className="relative flex flex-col xl:flex-row xl:items-start xl:gap-6">
      {/* Desktop Left Artifacts Panel */}
      {artifactsBetaEnabled &&
        (artifactsPanelOpen ? (
          <aside className="hidden xl:block xl:w-[340px] 2xl:w-[390px] shrink-0 sticky top-20 pt-4 z-30">
            <ChatArtifactsPanel />
          </aside>
        ) : (
          <div className="hidden xl:block shrink-0 sticky top-24 pt-6 z-30">
            <button
              type="button"
              onClick={() => setArtifactsPanelOpen(true)}
              title={t('artifacts.openPanel') || 'Open Artifacts Panel'}
              className="flex flex-col items-center gap-1.5 px-2.5 py-3 rounded-2xl border border-light-200 dark:border-[#2e2720] bg-light-secondary/90 dark:bg-[#14110e]/90 hover:border-[#b8864d]/70 text-black/70 dark:text-stone-300 hover:text-[#b8864d] shadow-md transition active:scale-95"
            >
              <PanelLeftOpen className="w-4 h-4 text-[#b8864d]" />
              <span className="text-[10px] font-semibold">
                {t('artifacts.panelTitle') || 'Artifacts'}
              </span>
              <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">
                {t('common.beta') || 'BETA'}
              </span>
              {artifacts.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#b8864d]/20 text-[#b8864d] font-bold">
                  {artifacts.length}
                </span>
              )}
            </button>
          </div>
        ))}

      {/* Mobile / Tablet Slide-over Left Artifacts Drawer */}
      {artifactsBetaEnabled && artifactsPanelOpen && (
        <div className="xl:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setArtifactsPanelOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[400px] lg:ml-[72px] h-full shadow-2xl">
            <ChatArtifactsPanel mobileDrawer />
          </div>
        </div>
      )}

      {/* Main Chat Column */}
      <div className="flex-1 min-w-0 max-w-screen-lg mx-auto w-full flex flex-col space-y-6 pt-8 pb-44 lg:pb-28 sm:px-4 md:px-6">
        {artifactsBetaEnabled &&
          !artifactsPanelOpen &&
          artifacts.length > 0 && (
            <div className="xl:hidden flex justify-start">
              <button
                type="button"
                onClick={() => setArtifactsPanelOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#b8864d]/40 bg-[#b8864d]/10 text-[#b8864d]"
              >
                <Files className="w-3.5 h-3.5" />
                <span>
                  {t('artifacts.panelTitle') || 'Artifacts'} ({artifacts.length}
                  )
                </span>
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">
                  {t('common.beta') || 'BETA'}
                </span>
              </button>
            </div>
          )}

        {sections.map((section, i) => {
          const isLast = i === sections.length - 1;

          return (
            <Fragment key={section.message.messageId}>
              <MessageBox
                section={section}
                sectionIndex={i}
                dividerRef={isLast ? dividerRef : undefined}
                isLast={isLast}
              />
              {!isLast && (
                <div className="h-px w-full bg-light-secondary dark:bg-dark-secondary" />
              )}
            </Fragment>
          );
        })}
        {loading && !messageAppeared && <MessageBoxLoading />}
        <div ref={messageEnd} className="h-0" />
        {dividerWidth > 0 && (
          <div
            className="fixed z-40 bottom-24 lg:bottom-6"
            style={{ width: dividerWidth }}
          >
            <div
              className="pointer-events-none absolute -bottom-6 left-0 right-0 h-[calc(100%+24px+24px)] dark:hidden"
              style={{
                background:
                  'linear-gradient(to top, #ffffff 0%, #ffffff 35%, rgba(255,255,255,0.95) 45%, rgba(255,255,255,0.85) 55%, rgba(255,255,255,0.7) 65%, rgba(255,255,255,0.5) 75%, rgba(255,255,255,0.3) 85%, rgba(255,255,255,0.1) 92%, transparent 100%)',
              }}
            />
            <div
              className="pointer-events-none absolute -bottom-6 left-0 right-0 h-[calc(100%+24px+24px)] hidden dark:block"
              style={{
                background:
                  'linear-gradient(to top, #0c0a09 0%, #0c0a09 35%, rgba(12,10,9,0.95) 45%, rgba(12,10,9,0.85) 55%, rgba(12,10,9,0.7) 65%, rgba(12,10,9,0.5) 75%, rgba(12,10,9,0.3) 85%, rgba(12,10,9,0.1) 92%, transparent 100%)',
              }}
            />
            <MessageInput />
          </div>
        )}
      </div>
    </div>
  );
};

export default Chat;
