'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense, useEffect, useState, useMemo } from 'react';
import DeleteChat from '@/components/DeleteChat';
import { formatTimeDifference, cn } from '@/lib/utils';
import {
  BookOpenText,
  ClockIcon,
  FileText,
  Globe2Icon,
  Clock,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Filter,
  Layers,
  ExternalLink,
  CheckCircle2,
  RotateCcw,
  Play,
  NotebookPen,
  Download,
  Loader2,
  Trash2,
  ChevronDown,
  Eye,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from '@/lib/i18n';
import CronList from '@/components/Crons/CronList';
import CreateEditCronDialog, {
  CronItem,
} from '@/components/Crons/CreateEditCronDialog';
import LoginDialog from '@/components/Auth/LoginDialog';
import { useBatchSearch } from '@/lib/batch-search/context';
import { useBulkSelection } from '@/lib/hooks/useBulkSelection';
import BulkSelectionToolbar from '@/components/BulkDelete/BulkSelectionToolbar';
import DeleteConfirmDialog from '@/components/BulkDelete/DeleteConfirmDialog';
import SelectionCheckbox from '@/components/BulkDelete/SelectionCheckbox';
import BulkExportDialog from '@/components/BulkExport/BulkExportDialog';
import { executeBulkDelete } from '@/lib/utils/bulkDeleteClient';
import { toast } from 'sonner';

export interface Chat {
  id: string;
  title: string;
  createdAt: string;
  sources: string[];
  files: { fileId: string; name: string }[];
}

const LibraryContent = () => {
  const searchParams = useSearchParams();
  const initialTab =
    searchParams.get('tab') === 'crons'
      ? 'crons'
      : searchParams.get('tab') === 'batch'
        ? 'batch'
        : 'chats';

  const [activeTab, setActiveTab] = useState<'chats' | 'crons' | 'batch'>(
    initialTab,
  );
  const [chats, setChats] = useState<Chat[]>([]);
  const [crons, setCrons] = useState<CronItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingCrons, setLoadingCrons] = useState(true);

  // Batch search & batch notes
  const batchSearch = useBatchSearch();
  const [batchNotes, setBatchNotes] = useState<any[]>([]);
  const [loadingBatchNotes, setLoadingBatchNotes] = useState(false);
  const [loadingNoteId, setLoadingNoteId] = useState<string | null>(null);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isPreviewExpanded, setIsPreviewExpanded] = useState(false);

  // Search & filtering for crons
  const [cronSearch, setCronSearch] = useState('');
  const [selectedWaypointFilter, setSelectedWaypointFilter] =
    useState<string>('all');
  const [isCreateCronOpen, setIsCreateCronOpen] = useState(false);

  // Multi-user & auth
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [instanceMode, setInstanceMode] = useState<string>('single');
  const [hasAdminPassword, setHasAdminPassword] = useState(true);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  const isGuest = instanceMode === 'multi' && !currentUser;

  const { t, locale } = useTranslation();

  // Bulk & single delete states
  const [chatBulkDeleteIds, setChatBulkDeleteIds] = useState<string[] | null>(
    null,
  );
  const [chatBulkDeleteIsAll, setChatBulkDeleteIsAll] = useState(false);
  const [isDeletingChats, setIsDeletingChats] = useState(false);
  const [isChatExportOpen, setIsChatExportOpen] = useState(false);

  const [batchNoteBulkDeleteIds, setBatchNoteBulkDeleteIds] = useState<
    string[] | null
  >(null);
  const [batchNoteBulkDeleteIsAll, setBatchNoteBulkDeleteIsAll] =
    useState(false);
  const [singleDeleteBatchNote, setSingleDeleteBatchNote] = useState<
    any | null
  >(null);
  const [isDeletingBatchNotes, setIsDeletingBatchNotes] = useState(false);
  const [isBatchNoteExportOpen, setIsBatchNoteExportOpen] = useState(false);
  const [isClearSessionConfirmOpen, setIsClearSessionConfirmOpen] =
    useState(false);

  const chatSelection = useBulkSelection({
    items: chats,
    getId: (c) => c.id,
    disableEscape: Boolean(chatBulkDeleteIds),
  });

  const batchNoteSelection = useBulkSelection({
    items: batchNotes,
    getId: (n) => n.id,
    disableEscape:
      Boolean(batchNoteBulkDeleteIds) ||
      Boolean(singleDeleteBatchNote) ||
      isClearSessionConfirmOpen,
  });

  const handleConfirmBulkDeleteChats = async () => {
    if (!chatBulkDeleteIds || chatBulkDeleteIds.length === 0) return;
    setIsDeletingChats(true);
    const result = await executeBulkDelete({
      endpoint: '/api/chats',
      ids: chatBulkDeleteIds,
      onUnauthorized: () => setIsLoginOpen(true),
      t,
    });
    setIsDeletingChats(false);

    if (result.deletedIds.length > 0) {
      const deletedSet = new Set(result.deletedIds);
      setChats((prev) => prev.filter((c) => !deletedSet.has(c.id)));
      setChatBulkDeleteIds(null);
      chatSelection.exitSelectionMode();
    } else if (result.ok) {
      setChatBulkDeleteIds(null);
    }
  };

  const handleConfirmBulkDeleteBatchNotes = async () => {
    if (!batchNoteBulkDeleteIds || batchNoteBulkDeleteIds.length === 0) return;
    setIsDeletingBatchNotes(true);
    const result = await executeBulkDelete({
      endpoint: '/api/scratchpad',
      ids: batchNoteBulkDeleteIds,
      onUnauthorized: () => setIsLoginOpen(true),
      t,
    });
    setIsDeletingBatchNotes(false);

    if (result.deletedIds.length > 0) {
      const deletedSet = new Set(result.deletedIds);
      setBatchNotes((prev) => prev.filter((n) => !deletedSet.has(n.id)));
      setBatchNoteBulkDeleteIds(null);
      batchNoteSelection.exitSelectionMode();
    } else if (result.ok) {
      setBatchNoteBulkDeleteIds(null);
    }
  };

  const handleConfirmSingleDeleteBatchNote = async () => {
    if (!singleDeleteBatchNote) return;
    setIsDeletingBatchNotes(true);
    try {
      const res = await fetch(`/api/scratchpad/${singleDeleteBatchNote.id}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        setIsLoginOpen(true);
        toast.error(t('crons.loginRequired') || 'Login required.');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data?.message ||
            t('bulkDelete.deleteError') ||
            'Failed to delete item.',
        );
      }
      toast.success(t('scratchpad.deleteSuccess') || 'Note was deleted.');
      setBatchNotes((prev) =>
        prev.filter((n) => n.id !== singleDeleteBatchNote.id),
      );
      setSingleDeleteBatchNote(null);
    } catch (err: any) {
      toast.error(
        err?.message || t('bulkDelete.deleteError') || 'Failed to delete item.',
      );
    } finally {
      setIsDeletingBatchNotes(false);
    }
  };

  const selectedBatchNotesItems = useMemo(() => {
    return batchNotes
      .filter((n) => batchNoteSelection.selectedIds.has(n.id))
      .map((n) => {
        const rawSources = Array.isArray(n.sources) ? n.sources : [];
        return {
          id: n.id,
          title: n.title || 'Batch Research Note',
          date: n.updatedAt
            ? new Date(n.updatedAt).toLocaleString()
            : undefined,
          content: n.content || '',
          sources: rawSources.map((s: any, idx: number) => ({
            title:
              s?.metadata?.title ||
              s?.title ||
              s?.metadata?.fileName ||
              `Source ${idx + 1}`,
            url: s?.metadata?.url || s?.url || '',
            snippet: s?.pageContent || s?.metadata?.snippet || s?.snippet || '',
          })),
        };
      });
  }, [batchNotes, batchNoteSelection.selectedIds]);

  const fetchCurrentUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user || null);
        if (data.instanceMode) {
          setInstanceMode(data.instanceMode);
        }
        if (typeof data.hasAdminPassword === 'boolean') {
          setHasAdminPassword(data.hasAdminPassword);
        }
      }
    } catch {
      setCurrentUser(null);
    }
  };

  const fetchChats = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/chats`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (res.ok) {
        const data = await res.json();
        setChats(Array.isArray(data.chats) ? data.chats : []);
      } else {
        setChats([]);
      }
    } catch (err) {
      console.error('Error fetching chats in library:', err);
      setChats([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchCrons = async () => {
    setLoadingCrons(true);
    try {
      const res = await fetch(`/api/crons`);
      if (res.ok) {
        const data = await res.json();
        setCrons(Array.isArray(data.crons) ? data.crons : []);
      } else {
        setCrons([]);
      }
    } catch (err) {
      console.error('Error fetching crons in library:', err);
      setCrons([]);
    } finally {
      setLoadingCrons(false);
    }
  };

  const fetchBatchNotes = async () => {
    setLoadingBatchNotes(true);
    try {
      const res = await fetch('/api/scratchpad');
      if (res.ok) {
        const data = await res.json();
        const allScratchpads = Array.isArray(data.scratchpads)
          ? data.scratchpads
          : [];
        setBatchNotes(
          allScratchpads.filter((item: any) => item.type === 'batch'),
        );
      }
    } catch (err) {
      console.error('Error fetching batch scratchpads:', err);
      setBatchNotes([]);
    } finally {
      setLoadingBatchNotes(false);
    }
  };

  useEffect(() => {
    fetchCurrentUser();
    fetchChats();
    fetchCrons();
    fetchBatchNotes();
  }, []);

  // Unique waypoints for filter dropdown
  const waypointFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of crons) {
      if (c.waypointId && c.waypointName) {
        map.set(c.waypointId, c.waypointName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [crons]);

  const filteredCrons = useMemo(() => {
    return crons.filter((c) => {
      if (
        selectedWaypointFilter !== 'all' &&
        c.waypointId !== selectedWaypointFilter
      ) {
        return false;
      }
      const q = cronSearch.toLowerCase().trim();
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.prompt.toLowerCase().includes(q) ||
        (c.waypointName && c.waypointName.toLowerCase().includes(q))
      );
    });
  }, [crons, selectedWaypointFilter, cronSearch]);

  const activeCronsCount = crons.filter((c) => c.enabled).length;

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col pt-8 border-b border-light-200/50 dark:border-[#221c16] pb-5 px-2">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <div className="flex items-center justify-center lg:justify-start">
            <div className="flex flex-col">
              <h1 className="text-3xl lg:text-4xl text-center lg:text-left text-black dark:text-stone-100 font-bold tracking-tight mb-1">
                {t('library.title')}
              </h1>
              <div className="px-1 text-xs sm:text-sm text-black/60 dark:text-stone-400 text-center lg:text-left">
                {t('library.subtitle')}
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center justify-center lg:justify-end gap-2 text-xs text-black/60 dark:text-stone-400">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-light-200 dark:border-[#2b231b] bg-light-primary dark:bg-[#14110e] px-3 py-1 font-medium">
              <BookOpenText size={14} className="text-[#b8864d]" />
              <span>
                {loading
                  ? t('library.loading')
                  : `${chats.length} ${chats.length === 1 ? t('common.chat') || 'czat' : t('common.chats') || 'czatów'}`}
              </span>
            </span>

            {!isGuest && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-light-200 dark:border-[#2b231b] bg-light-primary dark:bg-[#14110e] px-3 py-1 font-medium">
                <Clock size={14} className="text-[#b8864d]" />
                <span>
                  {loadingCrons
                    ? '...'
                    : `${crons.length} ${crons.length === 1 ? t('crons.countSingle') || 'schedule' : t('crons.countMultiple') || 'schedules'}`}
                </span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-full border border-light-200 dark:border-[#2b231b] bg-light-primary dark:bg-[#14110e] px-3 py-1 font-medium">
              <Layers size={14} className="text-cyan-400" />
              <span>
                {loadingBatchNotes
                  ? '...'
                  : `${batchNotes.length} ${t('library.batchNotesCount') || 'batch'}`}
              </span>
            </span>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center justify-between gap-3 mt-6 pt-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setActiveTab('chats')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition shrink-0 ${
                activeTab === 'chats'
                  ? 'bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/30 shadow-sm'
                  : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#181411]'
              }`}
            >
              <MessageSquare size={16} />
              <span>{t('crons.tabsChats') || 'All Chats'}</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-200 dark:bg-[#201b16] font-semibold">
                {chats.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('crons')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition shrink-0 ${
                activeTab === 'crons'
                  ? 'bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/30 shadow-sm'
                  : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#181411]'
              }`}
            >
              <Clock size={16} />
              <span>{t('crons.tabsCrons') || 'Schedules (Crons)'}</span>
              {!isGuest && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-200 dark:bg-[#201b16] font-semibold">
                  {crons.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('batch')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition shrink-0 ${
                activeTab === 'batch'
                  ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 shadow-sm font-semibold'
                  : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#181411]'
              }`}
            >
              <Layers
                size={16}
                className={
                  batchSearch.isSearching ? 'animate-pulse text-cyan-400' : ''
                }
              />
              <span>{t('library.tabsBatch') || 'Batch Search'}</span>
              {batchSearch.isSearching && (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
                </span>
              )}
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-200 dark:bg-[#201b16] font-semibold">
                {batchNotes.length}
              </span>
            </button>
          </div>

          {/* Action button in header if on crons tab and not guest */}
          {activeTab === 'crons' && !isGuest && (
            <button
              onClick={() => setIsCreateCronOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-medium text-xs hover:brightness-110 active:scale-95 transition shadow-sm shrink-0"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">
                {t('crons.create') || 'New schedule'}
              </span>
              <span className="sm:hidden">{t('common.add') || 'Add'}</span>
            </button>
          )}

          {/* Action button in header if on batch tab */}
          {activeTab === 'batch' && (
            <Link
              href="/batch-search"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white font-medium text-xs hover:brightness-110 active:scale-95 transition shadow-sm shrink-0"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">
                {t('batchSearch.newBatchSearch') || 'New Batch Search'}
              </span>
              <span className="sm:hidden">{t('common.add') || 'Add'}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Tab 1: Chats View */}
      {activeTab === 'chats' && (
        <>
          {loading ? (
            <div className="flex flex-row items-center justify-center min-h-[50vh]">
              <div className="w-8 h-8 border-2 border-[#b8864d] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (chats || []).length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[60vh] px-2 text-center">
              <div className="flex items-center justify-center w-12 h-12 rounded-2xl border border-light-200 dark:border-[#282119] bg-light-secondary dark:bg-[#14110e] text-[#b8864d]">
                <BookOpenText size={24} />
              </div>
              <p className="mt-3 text-black/70 dark:text-stone-300 text-sm font-medium">
                {t('library.noChatsFound')}
              </p>
              <p className="mt-1 text-black/50 dark:text-stone-500 text-xs">
                <Link
                  href="/"
                  className="text-[#b8864d] hover:underline font-medium"
                >
                  {t('library.startNewChat')}
                </Link>{' '}
                {t('library.toSeeItListed')}
              </p>
            </div>
          ) : (
            <div className="pt-6 pb-28 px-2 space-y-4">
              <div className="flex justify-start">
                <BulkSelectionToolbar
                  isSelectionMode={chatSelection.isSelectionMode}
                  selectedCount={chatSelection.selectedCount}
                  selectableCount={chatSelection.selectableCount}
                  allSelected={chatSelection.allSelected}
                  onToggleSelectionMode={chatSelection.toggleSelectionMode}
                  onSelectAll={chatSelection.selectAll}
                  onDeselectAll={chatSelection.deselectAll}
                  onDeleteSelected={() => {
                    setChatBulkDeleteIsAll(false);
                    setChatBulkDeleteIds(chatSelection.selectedIdsList);
                  }}
                  onDeleteAll={() => {
                    setChatBulkDeleteIsAll(true);
                    setChatBulkDeleteIds(chatSelection.selectableIds);
                  }}
                  onExportSelected={() => setIsChatExportOpen(true)}
                  disabled={isDeletingChats}
                  className={
                    chatSelection.isSelectionMode ? 'w-full' : undefined
                  }
                />
              </div>

              <div className="rounded-2xl border border-light-200 dark:border-[#251f19] overflow-hidden bg-light-primary dark:bg-[#14110e]">
                {chats.map((chat, index) => {
                  const safeSources = Array.isArray(chat?.sources)
                    ? chat.sources
                    : [];
                  const safeFiles = Array.isArray(chat?.files)
                    ? chat.files
                    : [];
                  const isSelected = chatSelection.selectedIds.has(chat.id);

                  const sourcesLabel =
                    safeSources.length === 0
                      ? null
                      : safeSources.length <= 2
                        ? safeSources
                            .filter((s) => typeof s === 'string')
                            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
                            .join(', ')
                        : `${safeSources
                            .slice(0, 2)
                            .filter((s) => typeof s === 'string')
                            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
                            .join(', ')} + ${safeSources.length - 2}`;

                  return (
                    <div
                      key={chat.id}
                      onClick={(e) => {
                        if (!chatSelection.isSelectionMode) return;
                        chatSelection.toggleItem(chat.id, e.shiftKey);
                      }}
                      className={cn(
                        'group flex flex-col gap-2 p-4 transition-colors duration-200',
                        chatSelection.isSelectionMode && 'cursor-pointer',
                        isSelected
                          ? 'bg-[#b8864d]/12 dark:bg-[#1e1711]'
                          : 'hover:bg-light-secondary dark:hover:bg-[#1a1612]',
                        index !== chats.length - 1 &&
                          'border-b border-light-200 dark:border-[#221c16]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {chatSelection.isSelectionMode && (
                            <SelectionCheckbox
                              checked={isSelected}
                              onToggle={(shiftKey) =>
                                chatSelection.toggleItem(chat.id, shiftKey)
                              }
                              className="mt-1"
                            />
                          )}
                          <Link
                            href={`/c/${chat.id}`}
                            onClick={(e) => {
                              if (chatSelection.isSelectionMode) {
                                e.preventDefault();
                              }
                            }}
                            className="flex-1 text-black dark:text-stone-100 text-base sm:text-lg font-medium leading-snug line-clamp-2 group-hover:text-[#b8864d] transition duration-200"
                            title={chat.title || 'Untitled'}
                          >
                            {chat.title || 'Untitled'}
                          </Link>
                        </div>
                        {!chatSelection.isSelectionMode && (
                          <div className="pt-0.5 shrink-0">
                            <DeleteChat
                              chatId={chat.id}
                              chats={chats}
                              setChats={setChats}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-black/60 dark:text-stone-400">
                        <span className="inline-flex items-center gap-1 text-xs">
                          <ClockIcon size={13} />
                          {chat.createdAt
                            ? formatTimeDifference(
                                new Date(),
                                chat.createdAt,
                                locale,
                              )
                            : ''}
                        </span>

                        {sourcesLabel && (
                          <span className="inline-flex items-center gap-1 text-xs border border-light-200 dark:border-[#2c241c] rounded-full px-2 py-0.5">
                            <Globe2Icon size={13} />
                            {sourcesLabel}
                          </span>
                        )}
                        {safeFiles.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs border border-light-200 dark:border-[#2c241c] rounded-full px-2 py-0.5">
                            <FileText size={13} />
                            {safeFiles.length}{' '}
                            {safeFiles.length === 1
                              ? t('common.file')
                              : t('common.files')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab 2: Crons (Harmonogramy ze wszystkich przestrzeni) */}
      {activeTab === 'crons' && (
        <div className="pt-5 pb-28 px-2 space-y-4">
          {isGuest ? (
            <div className="flex flex-col items-center justify-center min-h-[50vh] px-4 text-center py-12">
              <div className="flex items-center justify-center w-14 h-14 rounded-2xl border border-[#b8864d]/30 bg-[#b8864d]/10 text-[#b8864d] shadow-sm mb-4">
                <Clock size={28} />
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-black dark:text-stone-100">
                {t('crons.guestTitle') ||
                  'Schedules (Crons) require logging in'}
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-black/60 dark:text-stone-400 max-w-md leading-relaxed">
                {t('crons.guestDesc') ||
                  'Log in to create recurring tasks, define timed prompts, and automate AI analyses in Waypoints spaces.'}
              </p>
              <button
                type="button"
                onClick={() => setIsLoginOpen(true)}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-medium text-xs sm:text-sm hover:brightness-110 active:scale-95 transition shadow-sm"
              >
                <span>{t('auth.login') || 'Log in'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Filtering and Search Controls */}
              {crons.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-light-200 dark:border-[#251f19] bg-light-primary dark:bg-[#14110e]">
                  <div className="flex flex-wrap items-center gap-3 flex-1">
                    {/* Search input */}
                    <div className="relative flex-1 min-w-[200px] max-w-md">
                      <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
                      />
                      <input
                        type="text"
                        value={cronSearch}
                        onChange={(e) => setCronSearch(e.target.value)}
                        placeholder={
                          t('crons.searchPlaceholder') ||
                          'Search task, prompt, or space...'
                        }
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs text-black dark:text-stone-200 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d]/70 transition"
                      />
                    </div>

                    {/* Waypoint filter dropdown */}
                    {waypointFilterOptions.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Filter size={13} className="text-[#b8864d] shrink-0" />
                        <select
                          value={selectedWaypointFilter}
                          onChange={(e) =>
                            setSelectedWaypointFilter(e.target.value)
                          }
                          className="px-2.5 py-1.5 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]/70 transition"
                        >
                          <option value="all">
                            {t('crons.allSpaces') || 'All spaces'}
                          </option>
                          {waypointFilterOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Stats pill */}
                  <div className="text-xs text-black/60 dark:text-stone-400 self-end sm:self-center">
                    {t('crons.activeCount') || 'Active:'}{' '}
                    <span className="font-semibold text-emerald-500">
                      {activeCronsCount}
                    </span>{' '}
                    / {crons.length}
                  </div>
                </div>
              )}

              {/* Crons List Content */}
              {loadingCrons ? (
                <div className="flex flex-row items-center justify-center min-h-[40vh]">
                  <div className="w-8 h-8 border-2 border-[#b8864d] border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <CronList
                  crons={filteredCrons}
                  onCronsChange={setCrons}
                  onRequireLogin={() => setIsLoginOpen(true)}
                  onCreateNew={() => setIsCreateCronOpen(true)}
                  showWaypointBadge={true}
                  emptyTitle={
                    t('crons.emptyLibraryTitle') || 'No schedules in library'
                  }
                  emptyDesc={
                    t('crons.emptyLibraryDesc') ||
                    'Create a recurring task linked to any waypoint to automate AI research.'
                  }
                />
              )}

              {/* Global Create Cron Dialog */}
              <CreateEditCronDialog
                isOpen={isCreateCronOpen}
                setIsOpen={setIsCreateCronOpen}
                onSaved={(newCron) => setCrons([newCron, ...crons])}
                onRequireLogin={() => setIsLoginOpen(true)}
              />
            </>
          )}
        </div>
      )}

      {/* Tab 3: Batch Search View */}
      {activeTab === 'batch' && (
        <div className="pt-6 pb-28 px-2 space-y-6">
          {/* Active Batch Session Banner / Card */}
          {batchSearch.items.length > 0 && (
            <div className="p-5 rounded-2xl border border-cyan-500/30 bg-cyan-950/10 dark:bg-[#10191c] shadow-md space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center space-x-3">
                  <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                        {t('library.activeBatchSession') ||
                          'Active Batch Search Session'}
                      </h3>
                      {batchSearch.isSearching ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                          <span>
                            {t('batchSearch.statusSearching') || 'Searching'}
                          </span>
                        </span>
                      ) : batchSearch.completedCount ===
                        batchSearch.totalQueries ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            {t('batchSearch.statusCompleted') || 'Completed'}
                          </span>
                        </span>
                      ) : batchSearch.isPaused ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-semibold">
                          <span>{t('batchSearch.pause') || 'Paused'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-stone-500/20 text-stone-400 text-[10px] font-semibold">
                          <span>
                            {t('batchSearch.statusPending') || 'Ready'}
                          </span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      {batchSearch.completedCount} / {batchSearch.totalQueries}{' '}
                      {t('batchSearch.statusCompleted') || 'completed'}
                      {batchSearch.errorCount > 0 &&
                        ` (${batchSearch.errorCount} failed)`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {batchSearch.completedCount > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={batchSearch.isSavingToScratchpad}
                        onClick={async () => {
                          const res = await batchSearch.saveToScratchpad();
                          if (res?.id) {
                            await fetchBatchNotes();
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md shadow-emerald-600/20 text-xs font-semibold flex items-center space-x-1.5 transition disabled:opacity-50 active:scale-95 cursor-pointer"
                        title={
                          t('library.saveBatchToScratchpad') ||
                          'Zapisz w Szkicowniku'
                        }
                      >
                        {batchSearch.isSavingToScratchpad ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <NotebookPen className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {batchSearch.isSavingToScratchpad
                            ? t('library.savingBatchToScratchpad') ||
                              'Zapisywanie...'
                            : t('library.saveBatchToScratchpad') ||
                              'Zapisz w Szkicowniku'}
                        </span>
                      </button>

                      {/* Export options dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setIsExportDropdownOpen(!isExportDropdownOpen)
                          }
                          className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-[#2a241d] bg-light-secondary/60 dark:bg-[#1a140f] hover:border-cyan-500/40 text-xs font-medium text-stone-700 dark:text-stone-300 flex items-center space-x-1.5 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-stone-400" />
                          <span>{t('library.exportBatch') || 'Eksportuj'}</span>
                          <ChevronDown className="w-3 h-3 text-stone-400" />
                        </button>
                        {isExportDropdownOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => setIsExportDropdownOpen(false)}
                            />
                            <div className="absolute right-0 mt-1 w-44 rounded-xl border border-light-300 dark:border-[#2a241d] bg-light-primary dark:bg-[#15120e] shadow-xl py-1 z-50 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  batchSearch.exportAsMarkdown();
                                  setIsExportDropdownOpen(false);
                                }}
                                className="w-full text-left px-3 py-2 hover:bg-light-secondary dark:hover:bg-[#201a14] flex items-center space-x-2 text-stone-700 dark:text-stone-300 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                                <span>
                                  {t('library.exportMarkdown') ||
                                    'Markdown (.md)'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  batchSearch.exportAsCsv();
                                  setIsExportDropdownOpen(false);
                                }}
                                className="w-full text-left px-3 py-2 hover:bg-light-secondary dark:hover:bg-[#201a14] flex items-center space-x-2 text-stone-700 dark:text-stone-300 cursor-pointer"
                              >
                                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                                <span>
                                  {t('library.exportCsv') || 'CSV (.csv)'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  batchSearch.exportAsTxt();
                                  setIsExportDropdownOpen(false);
                                }}
                                className="w-full text-left px-3 py-2 hover:bg-light-secondary dark:hover:bg-[#201a14] flex items-center space-x-2 text-stone-700 dark:text-stone-300 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-amber-400" />
                                <span>
                                  {t('library.exportTxt') || 'Tekst (.txt)'}
                                </span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      batchSearch.setActiveTab('results');
                      batchSearch.openModal();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-semibold flex items-center space-x-1.5 transition cursor-pointer"
                    title={
                      t('library.previewAndRegenerate') ||
                      'Podgląd i regeneracja'
                    }
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {t('library.previewAndRegenerate') ||
                        'Podgląd i regeneracja'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      batchSearch.setActiveTab(
                        batchSearch.completedCount > 0 ? 'results' : 'queue',
                      );
                      batchSearch.openModal();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center space-x-1.5 transition cursor-pointer"
                  >
                    <span>{t('library.openBatchStudio') || 'Open Studio'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>

                  {batchSearch.isFloatingHidden && (
                    <button
                      type="button"
                      onClick={() => batchSearch.setIsFloatingHidden(false)}
                      className="px-3.5 py-1.5 rounded-xl bg-light-secondary dark:bg-[#1a140f] hover:bg-[#b8864d]/20 text-stone-700 dark:text-stone-300 hover:text-[#b8864d] border border-stone-300 dark:border-[#2a241d] text-xs font-semibold flex items-center space-x-1.5 transition cursor-pointer"
                      title={
                        t('batchSearch.showFloating') ||
                        'Pokaż widżet pływający'
                      }
                    >
                      <Eye className="w-3.5 h-3.5 text-[#b8864d]" />
                      <span>
                        {t('batchSearch.showFloating') || 'Pokaż widżet'}
                      </span>
                    </button>
                  )}

                  {(batchSearch.completedCount === batchSearch.totalQueries ||
                    !batchSearch.isSearching) && (
                    <button
                      type="button"
                      onClick={() => setIsClearSessionConfirmOpen(true)}
                      title={t('library.clearBatchSession') || 'Wyczyść sesję'}
                      className="p-1.5 rounded-xl border border-stone-300 dark:border-[#2a241d] hover:border-red-500/40 text-stone-400 hover:text-red-400 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Progress bar */}
              <div className="space-y-1">
                <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-[#1d262b] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-teal-400 transition-all duration-300"
                    style={{
                      width: `${batchSearch.totalQueries > 0 ? (batchSearch.completedCount / batchSearch.totalQueries) * 100 : 0}%`,
                    }}
                  />
                </div>
                {batchSearch.isSearching && batchSearch.currentRunningQuery && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                    {t('batchSearch.statusSearching') || 'Searching'}: &ldquo;
                    {batchSearch.currentRunningQuery}&rdquo;
                  </p>
                )}
              </div>

              {/* Expandable Query Preview with inline regeneration */}
              {batchSearch.items.length > 0 &&
                batchSearch.completedCount > 0 && (
                  <div className="pt-2 border-t border-cyan-500/20">
                    <button
                      type="button"
                      onClick={() => setIsPreviewExpanded(!isPreviewExpanded)}
                      className="w-full flex items-center justify-between text-xs text-cyan-400 hover:text-cyan-300 font-medium py-1 transition cursor-pointer"
                    >
                      <span className="flex items-center space-x-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {isPreviewExpanded
                            ? t('library.hideQueryPreview') ||
                              'Ukryj podgląd pytań'
                            : `${t('library.toggleQueryPreview') || 'Pokaż podgląd pytań i odpowiedzi'} (${batchSearch.completedCount})`}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          'w-3.5 h-3.5 transition-transform duration-200',
                          isPreviewExpanded && 'rotate-180',
                        )}
                      />
                    </button>

                    {isPreviewExpanded && (
                      <div className="mt-3 space-y-3 max-h-[460px] overflow-y-auto pr-1">
                        {batchSearch.items.map((it, idx) => {
                          if (
                            !it.response &&
                            it.status !== 'completed' &&
                            it.status !== 'searching'
                          )
                            return null;
                          const isRegeneratingThis = it.status === 'searching';
                          return (
                            <div
                              key={it.id || `preview-${idx}`}
                              className="p-3.5 rounded-xl bg-light-primary/80 dark:bg-[#141210] border border-stone-200 dark:border-[#2a231c] text-xs space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center space-x-2 min-w-0">
                                  <span className="font-mono font-bold text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded text-[11px] shrink-0">
                                    #{it.number}
                                  </span>
                                  <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                                    {it.query}
                                  </span>
                                </div>
                                <div className="flex items-center space-x-1.5 shrink-0">
                                  <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-stone-100 dark:bg-[#201a14] text-stone-400">
                                    {it.optimizationMode || 'balanced'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={batchSearch.isSearching}
                                    onClick={() =>
                                      batchSearch.regenerateSingleQuery(idx)
                                    }
                                    title={
                                      t('batchSearch.regenerateNote') ||
                                      'Regeneruj tę notatkę'
                                    }
                                    className="px-2 py-1 rounded-lg border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/20 text-xs font-medium transition flex items-center space-x-1 disabled:opacity-40 cursor-pointer"
                                  >
                                    {isRegeneratingThis ? (
                                      <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                                    ) : (
                                      <RotateCcw className="w-3 h-3" />
                                    )}
                                    <span className="text-[11px]">
                                      {isRegeneratingThis
                                        ? t('library.regeneratingQuery') ||
                                          'Regenerowanie...'
                                        : t('batchSearch.regenerateNote') ||
                                          'Regeneruj'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              {isRegeneratingThis ? (
                                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center space-x-2 text-cyan-400 text-[11px] animate-pulse">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>
                                    {t('batchSearch.statusSearching') ||
                                      'Searching'}{' '}
                                    &amp; synthesising updated note...
                                  </span>
                                </div>
                              ) : (
                                <p className="text-[11px] text-stone-600 dark:text-stone-300 line-clamp-3 leading-relaxed">
                                  {it.response}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* Saved Batch Research Notes */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-light-200 dark:border-[#221c16]">
              <div>
                <h2 className="text-base font-bold text-black dark:text-stone-100 flex items-center space-x-2">
                  <span>
                    {t('library.viewBatchNotes') || 'Saved Batch Research'}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-400 font-semibold">
                    {batchNotes.length}
                  </span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('library.viewBatchNotesDesc') ||
                    'Structured research documents generated from batch queries and saved to Scratchpad.'}
                </p>
              </div>
            </div>

            {batchNotes.length > 0 && (
              <div className="flex justify-start">
                <BulkSelectionToolbar
                  isSelectionMode={batchNoteSelection.isSelectionMode}
                  selectedCount={batchNoteSelection.selectedCount}
                  selectableCount={batchNoteSelection.selectableCount}
                  allSelected={batchNoteSelection.allSelected}
                  onToggleSelectionMode={batchNoteSelection.toggleSelectionMode}
                  onSelectAll={batchNoteSelection.selectAll}
                  onDeselectAll={batchNoteSelection.deselectAll}
                  onDeleteSelected={() => {
                    setBatchNoteBulkDeleteIsAll(false);
                    setBatchNoteBulkDeleteIds(
                      batchNoteSelection.selectedIdsList,
                    );
                  }}
                  onDeleteAll={() => {
                    setBatchNoteBulkDeleteIsAll(true);
                    setBatchNoteBulkDeleteIds(batchNoteSelection.selectableIds);
                  }}
                  onExportSelected={() => setIsBatchNoteExportOpen(true)}
                  disabled={isDeletingBatchNotes}
                  className={
                    batchNoteSelection.isSelectionMode ? 'w-full' : undefined
                  }
                />
              </div>
            )}

            {loadingBatchNotes ? (
              <div className="flex flex-row items-center justify-center min-h-[30vh]">
                <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : batchNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-3xl border border-dashed border-light-300 dark:border-[#2a241d] bg-light-secondary/20 dark:bg-[#14100d]/20">
                <div className="p-4 rounded-3xl bg-cyan-500/10 text-cyan-400 mb-4">
                  <Layers className="w-8 h-8" />
                </div>
                <h3 className="text-base font-semibold text-stone-800 dark:text-stone-200">
                  {t('library.noBatchSearchesTitle') ||
                    'No batch research saved yet'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mt-1 mb-6">
                  {t('library.noBatchSearchesDesc') ||
                    'Run structured batch search across dozens or hundreds of concepts from CSV and save them here.'}
                </p>
                <Link
                  href="/batch-search"
                  className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white font-semibold text-xs transition shadow-lg shadow-cyan-600/20"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {t('batchSearch.newBatchSearch') || 'Launch Batch Search'}
                  </span>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {batchNotes.map((note) => {
                  const isSelected = batchNoteSelection.selectedIds.has(
                    note.id,
                  );
                  return (
                    <Link
                      key={note.id}
                      href={`/scratchpad/${note.id}`}
                      onClick={(e) => {
                        if (batchNoteSelection.isSelectionMode) {
                          e.preventDefault();
                          batchNoteSelection.toggleItem(note.id, e.shiftKey);
                        }
                      }}
                      className={cn(
                        'group flex flex-col justify-between p-5 rounded-2xl bg-light-secondary dark:bg-[#14110e] border transition-all duration-200 shadow-sm hover:shadow-lg hover:shadow-black/20',
                        isSelected
                          ? 'border-[#b8864d] bg-[#b8864d]/10 dark:bg-[#1e1711] ring-1 ring-[#b8864d]/40'
                          : 'border-cyan-500/20 hover:border-cyan-500/60 dark:hover:border-cyan-500/60',
                      )}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {batchNoteSelection.isSelectionMode && (
                              <SelectionCheckbox
                                checked={isSelected}
                                onToggle={(shiftKey) =>
                                  batchNoteSelection.toggleItem(
                                    note.id,
                                    shiftKey,
                                  )
                                }
                              />
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-[10px] font-bold tracking-wider uppercase flex items-center space-x-1 shrink-0">
                              <Layers className="w-2.5 h-2.5" />
                              <span>
                                {t('scratchpad.badgeBatch') || 'BATCH RESEARCH'}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-stone-400 flex items-center space-x-1">
                              <Clock className="w-3 h-3" />
                              <span>
                                {formatTimeDifference(note.updatedAt, locale)}
                              </span>
                            </span>
                            {!batchNoteSelection.isSelectionMode && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setSingleDeleteBatchNote(note);
                                }}
                                title={t('common.delete') || 'Delete'}
                                className="p-1 rounded-lg text-stone-400 hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 group-hover:text-cyan-400 transition line-clamp-1 mb-1.5">
                          {note.title ||
                            t('scratchpad.untitled') ||
                            'Untitled Batch Note'}
                        </h3>

                        <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-3 leading-relaxed mb-4">
                          {note.excerpt ||
                            `(${t('scratchpad.blankSketch') || 'Empty note'})`}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-light-200/50 dark:border-[#221c16] flex items-center justify-between text-[11px] text-stone-400">
                        <div className="flex items-center space-x-2">
                          {note.metadata?.batchCount && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 font-medium text-[10px]">
                              {note.metadata.batchCount}{' '}
                              {t('scratchpad.queries') || 'queries'}
                            </span>
                          )}
                          {note.sourcesCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 font-medium text-[10px]">
                              {note.sourcesCount}{' '}
                              {t('common.sources') || 'sources'}
                            </span>
                          )}
                        </div>
                        {!batchNoteSelection.isSelectionMode && (
                          <div className="flex items-center space-x-2">
                            <button
                              type="button"
                              disabled={loadingNoteId === note.id}
                              onClick={async (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setLoadingNoteId(note.id);
                                try {
                                  await batchSearch.loadSavedBatchSession(note);
                                } finally {
                                  setLoadingNoteId(null);
                                }
                              }}
                              title={
                                t('library.loadIntoStudio') ||
                                'Load into studio and regenerate'
                              }
                              className="px-2 py-0.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 text-[10px] font-semibold flex items-center space-x-1 transition cursor-pointer disabled:opacity-50"
                            >
                              {loadingNoteId === note.id ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin text-cyan-400" />
                              ) : (
                                <RotateCcw className="w-2.5 h-2.5" />
                              )}
                              <span>
                                {t('library.loadIntoStudio') || 'Regeneruj'}
                              </span>
                            </button>
                            <ExternalLink className="w-3.5 h-3.5 text-stone-400 group-hover:text-cyan-400 transition" />
                          </div>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      <DeleteConfirmDialog
        isOpen={Boolean(chatBulkDeleteIds && chatBulkDeleteIds.length > 0)}
        onClose={() => setChatBulkDeleteIds(null)}
        onConfirm={handleConfirmBulkDeleteChats}
        isDeleting={isDeletingChats}
        title={
          chatBulkDeleteIsAll
            ? t('bulkDelete.confirmAllTitle', {
                count: chatBulkDeleteIds?.length || 0,
              }) || `Delete all ${chatBulkDeleteIds?.length || 0} item(s)?`
            : t('bulkDelete.confirmTitle', {
                count: chatBulkDeleteIds?.length || 0,
              }) || `Delete ${chatBulkDeleteIds?.length || 0} selected item(s)?`
        }
        description={
          t('bulkDelete.confirmDescChats') ||
          'This action cannot be undone. All messages in the selected chats will be permanently removed.'
        }
      />

      <DeleteConfirmDialog
        isOpen={Boolean(
          batchNoteBulkDeleteIds && batchNoteBulkDeleteIds.length > 0,
        )}
        onClose={() => setBatchNoteBulkDeleteIds(null)}
        onConfirm={handleConfirmBulkDeleteBatchNotes}
        isDeleting={isDeletingBatchNotes}
        title={
          batchNoteBulkDeleteIsAll
            ? t('bulkDelete.confirmAllTitle', {
                count: batchNoteBulkDeleteIds?.length || 0,
              }) || `Delete all ${batchNoteBulkDeleteIds?.length || 0} item(s)?`
            : t('bulkDelete.confirmTitle', {
                count: batchNoteBulkDeleteIds?.length || 0,
              }) ||
              `Delete ${batchNoteBulkDeleteIds?.length || 0} selected item(s)?`
        }
        description={
          t('bulkDelete.confirmDescBatchNotes') ||
          'This action cannot be undone. Selected saved batch research documents will be permanently removed.'
        }
      />

      <DeleteConfirmDialog
        isOpen={Boolean(singleDeleteBatchNote)}
        onClose={() => setSingleDeleteBatchNote(null)}
        onConfirm={handleConfirmSingleDeleteBatchNote}
        isDeleting={isDeletingBatchNotes}
        title={
          t('bulkDelete.singleDeleteBatchNoteTitle') || 'Delete batch research?'
        }
        description={
          t('bulkDelete.singleDeleteBatchNoteDesc') ||
          'Are you sure you want to permanently delete this saved batch research document?'
        }
      />

      <DeleteConfirmDialog
        isOpen={isClearSessionConfirmOpen}
        onClose={() => setIsClearSessionConfirmOpen(false)}
        onConfirm={() => {
          batchSearch.clearBatch();
          setIsClearSessionConfirmOpen(false);
        }}
        title={t('library.clearBatchSession') || 'Clear batch session'}
        description={
          t('library.clearBatchSessionConfirm') ||
          'Are you sure you want to clear the current batch search session?'
        }
        confirmLabel={t('common.clear') || 'Clear'}
      />

      {/* Bulk Export Dialogs */}
      <BulkExportDialog
        isOpen={isChatExportOpen}
        onClose={() => setIsChatExportOpen(false)}
        selectedCount={chatSelection.selectedCount}
        itemType="chats"
        selectedIds={chatSelection.selectedIdsList}
      />

      <BulkExportDialog
        isOpen={isBatchNoteExportOpen}
        onClose={() => setIsBatchNoteExportOpen(false)}
        selectedCount={batchNoteSelection.selectedCount}
        itemType="batch"
        items={selectedBatchNotesItems}
      />

      {/* Login Dialog if needed */}
      <LoginDialog
        isOpen={isLoginOpen}
        setIsOpen={setIsLoginOpen}
        currentUser={currentUser}
        onAuthChange={() => {
          fetchCurrentUser();
          fetchChats();
          fetchCrons();
          fetchBatchNotes();
        }}
        hasAdminPassword={hasAdminPassword}
        instanceMode={instanceMode as 'single' | 'multi'}
      />
    </div>
  );
};

const Page = () => {
  return (
    <Suspense
      fallback={
        <div className="flex flex-row items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-2 border-[#b8864d] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LibraryContent />
    </Suspense>
  );
};

export default Page;
