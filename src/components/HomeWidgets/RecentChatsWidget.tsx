'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageSquare, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  HomeWidgetVariant,
  RecentChatsWidgetSettings,
  RecentChatsWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './WidgetCardShell';

interface ChatSummary {
  id: string;
  title: string;
  createdAt: string;
}

interface RecentChatsWidgetProps {
  variant?: RecentChatsWidgetVariant;
  settings?: RecentChatsWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const RecentChatsWidget: React.FC<RecentChatsWidgetProps> = ({
  variant = 'list',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}) => {
  const { t } = useTranslation();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const limit = Math.min(Math.max(settings?.limit ?? 3, 2), 4);

  const fetchChats = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch('/api/chats');
      if (res.status === 401 || res.status === 403) {
        setChats([]);
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const list = Array.isArray(data?.chats) ? data.chats : [];
      setChats(list.slice(0, limit));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    fetchChats();
  }, [fetchChats]);

  return (
    <WidgetCardShell
      type="recent-chats"
      title={t('widgets.recentChatsTitle') || 'Recent Threads'}
      variant={variant}
      loading={loading}
      onRefresh={fetchChats}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className="min-h-[128px]"
    >
      {loading ? (
        <div className="animate-pulse space-y-2 py-1">
          <div className="h-3.5 w-full rounded bg-light-200 dark:bg-[#25201a]" />
          <div className="h-3.5 w-5/6 rounded bg-light-200 dark:bg-[#25201a]" />
          <div className="h-3.5 w-3/4 rounded bg-light-200 dark:bg-[#25201a]" />
        </div>
      ) : error ? (
        <div className="my-auto text-xs text-red-400">
          {t('widgets.couldNotLoadChats') || 'Could not load recent threads.'}
        </div>
      ) : chats.length === 0 ? (
        <div className="my-auto text-xs text-black/50 dark:text-stone-400">
          {t('widgets.noRecentChats') || 'No recent conversations yet.'}
        </div>
      ) : (
        <div className="space-y-1">
          {chats.map((chat) => (
            <Link
              key={chat.id}
              href={`/c/${encodeURIComponent(chat.id)}`}
              className="group flex items-center justify-between gap-2 px-1.5 py-1 -mx-1.5 rounded-lg hover:bg-light-200/60 dark:hover:bg-dark-200/70 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare
                  size={12}
                  className="text-black/40 dark:text-stone-500 group-hover:text-bronze-500 shrink-0"
                />
                <span className="text-xs text-black/85 dark:text-stone-200 truncate">
                  {chat.title || 'Untitled'}
                </span>
              </div>
              {variant === 'list' && (
                <ArrowRight
                  size={11}
                  className="text-black/30 dark:text-stone-500 group-hover:text-bronze-500 shrink-0 transition-colors"
                />
              )}
            </Link>
          ))}
        </div>
      )}
    </WidgetCardShell>
  );
};

export default RecentChatsWidget;
