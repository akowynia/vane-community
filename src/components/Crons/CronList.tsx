'use client';

import React, { useState, useMemo, Fragment } from 'react';
import Link from 'next/link';
import {
  Clock,
  Calendar,
  Play,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  MessageSquare,
  Globe2,
  Cpu,
  Sparkles,
  Search,
  Check,
} from 'lucide-react';
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from '@headlessui/react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import { formatTimeDifference, cn } from '@/lib/utils';
import WaypointIcon from '@/components/Waypoints/WaypointIcon';
import { describeSchedule } from '@/lib/cron/parser';
import { CronItem, CreateEditCronDialog } from './CreateEditCronDialog';
import { useBulkSelection } from '@/lib/hooks/useBulkSelection';
import BulkSelectionToolbar from '@/components/BulkDelete/BulkSelectionToolbar';
import DeleteConfirmDialog from '@/components/BulkDelete/DeleteConfirmDialog';
import BulkExportDialog from '@/components/BulkExport/BulkExportDialog';
import { executeBulkDelete } from '@/lib/utils/bulkDeleteClient';

interface CronListProps {
  crons: CronItem[];
  onCronsChange: (updatedList: CronItem[]) => void;
  fixedWaypointId?: string;
  onRequireLogin?: () => void;
  emptyTitle?: string;
  emptyDesc?: string;
  onCreateNew?: () => void;
  showWaypointBadge?: boolean;
}

export const CronList: React.FC<CronListProps> = ({
  crons,
  onCronsChange,
  fixedWaypointId,
  onRequireLogin,
  emptyTitle,
  emptyDesc,
  onCreateNew,
  showWaypointBadge = true,
}) => {
  const { t, locale } = useTranslation();
  const isPl = locale.startsWith('pl');

  const [runningCronId, setRunningCronId] = useState<string | null>(null);
  const [editingCron, setEditingCron] = useState<CronItem | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CronItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const [bulkDeleteIsAll, setBulkDeleteIsAll] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkExportOpen, setIsBulkExportOpen] = useState(false);

  const selection = useBulkSelection({
    items: crons,
    getId: (c) => c.id,
    canSelect: (c) => c.isOwner !== false,
    disableEscape:
      Boolean(deleteTarget) || Boolean(bulkDeleteIds) || isEditDialogOpen,
  });

  const selectedCronItems = useMemo(() => {
    return crons
      .filter((c) => selection.selectedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        title: c.name || 'Scheduled Task',
        subtitle: `Schedule: ${c.schedule} • Model: ${c.chatModelKey || 'default'} • Status: ${c.enabled ? 'Active' : 'Paused'}`,
        content: [
          `**Prompt / Query**:\n${c.prompt || ''}`,
          `**Schedule Expression**:\n\`${c.schedule}\``,
          c.waypointName ? `**Waypoint Space**:\n${c.waypointName}` : '',
          c.lastRunAt
            ? `**Last Run**:\n${new Date(c.lastRunAt).toLocaleString()}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        sources: Array.isArray(c.sources)
          ? c.sources.map((s, idx) => ({
              title: typeof s === 'string' ? s : `Source ${idx + 1}`,
              url:
                typeof s === 'string' && s.startsWith('http') ? s : undefined,
            }))
          : [],
      }));
  }, [crons, selection.selectedIds]);

  const handleConfirmBulkDelete = async () => {
    if (!bulkDeleteIds || bulkDeleteIds.length === 0) return;
    setIsBulkDeleting(true);
    const result = await executeBulkDelete({
      endpoint: '/api/crons',
      ids: bulkDeleteIds,
      onUnauthorized: onRequireLogin,
      t,
      fallbackError:
        t('crons.deleteErrorFallback') || 'Failed to delete schedules.',
    });
    setIsBulkDeleting(false);

    if (result.deletedIds.length > 0) {
      const deletedSet = new Set(result.deletedIds);
      onCronsChange(crons.filter((c) => !deletedSet.has(c.id)));
      setBulkDeleteIds(null);
      selection.exitSelectionMode();
    } else if (result.ok) {
      setBulkDeleteIds(null);
    }
  };

  // Toggle active/inactive
  const handleToggleEnabled = async (cron: CronItem) => {
    try {
      const res = await fetch(`/api/crons/${cron.id}/toggle`, {
        method: 'PATCH',
      });

      if (res.status === 401) {
        if (onRequireLogin) onRequireLogin();
        toast.error(t('crons.loginRequired') || 'Login required.');
        return;
      }

      if (res.ok) {
        const data = await res.json();
        toast.success(
          data.message ||
            t('crons.toggleSuccess') ||
            'Schedule status changed.',
        );
        onCronsChange(
          crons.map((c) =>
            c.id === cron.id
              ? { ...c, ...data.cron, enabled: data.enabled }
              : c,
          ),
        );
      } else {
        const err = await res.json();
        throw new Error(
          err?.message ||
            t('crons.toggleErrorGeneric') ||
            'Error toggling status',
        );
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('crons.toggleErrorFallback') ||
          'Failed to change the task status.',
      );
    }
  };

  // Run Now on demand
  const handleRunNow = async (cron: CronItem) => {
    setRunningCronId(cron.id);
    try {
      const res = await fetch(`/api/crons/${cron.id}/run`, {
        method: 'POST',
      });

      if (res.status === 401) {
        if (onRequireLogin) onRequireLogin();
        toast.error(t('crons.loginRequired') || 'Login required.');
        return;
      }

      if (res.ok) {
        const data = await res.json();
        toast.success(t('crons.runSuccess') || 'Task executed successfully!', {
          action: data.chatId
            ? {
                label: t('crons.openChatAction') || 'Open chat',
                onClick: () => {
                  window.location.href = `/c/${data.chatId}`;
                },
              }
            : undefined,
        });

        if (data.cron) {
          onCronsChange(
            crons.map((c) => (c.id === cron.id ? { ...c, ...data.cron } : c)),
          );
        }
      } else {
        const err = await res.json();
        throw new Error(
          err?.message ||
            t('crons.runErrorGeneric') ||
            'Error running the task',
        );
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('crons.runErrorFallback') ||
          'An error occurred while running the task.',
      );
    } finally {
      setRunningCronId(null);
    }
  };

  // Delete
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/crons/${deleteTarget.id}`, {
        method: 'DELETE',
      });

      if (res.status === 401) {
        if (onRequireLogin) onRequireLogin();
        toast.error(t('crons.loginRequired') || 'Login required.');
        return;
      }

      if (res.ok) {
        toast.success(
          t('crons.deleteSuccess') || 'Schedule deleted successfully.',
        );
        onCronsChange(crons.filter((c) => c.id !== deleteTarget.id));
        setDeleteTarget(null);
      } else {
        const err = await res.json();
        throw new Error(
          err?.message || t('crons.deleteErrorGeneric') || 'Error deleting',
        );
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('crons.deleteErrorFallback') ||
          'Failed to delete the schedule.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaved = (saved: CronItem) => {
    const idx = crons.findIndex((c) => c.id === saved.id);
    if (idx >= 0) {
      const updated = [...crons];
      updated[idx] = { ...updated[idx], ...saved };
      onCronsChange(updated);
    } else {
      onCronsChange([saved, ...crons]);
    }
  };

  if (crons.length === 0) {
    return (
      <div className="text-center py-14 px-4 rounded-3xl border border-dashed border-light-300 dark:border-[#282018] bg-light-secondary/30 dark:bg-[#110e0c]/40">
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#b8864d]/25 to-[#b8864d]/5 border border-[#b8864d]/30 text-[#b8864d] inline-flex mb-3">
          <Clock size={32} />
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-black dark:text-stone-200 mb-1">
          {emptyTitle ||
            t('crons.noCronsFound') ||
            'No scheduled tasks configured.'}
        </h3>
        <p className="text-xs text-black/60 dark:text-stone-400 max-w-md mx-auto mb-5 leading-relaxed">
          {emptyDesc ||
            t('crons.noCronsDesc') ||
            'Define a recurring task with a prompt, and the AI model will automatically generate analyses at the times you choose.'}
        </p>
        {onCreateNew && (
          <button
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] font-medium text-xs hover:brightness-110 active:scale-95 transition shadow-sm"
          >
            <Clock size={15} />
            <span>{t('crons.create') || 'New schedule'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-start">
        <BulkSelectionToolbar
          isSelectionMode={selection.isSelectionMode}
          selectedCount={selection.selectedCount}
          selectableCount={selection.selectableCount}
          allSelected={selection.allSelected}
          onToggleSelectionMode={selection.toggleSelectionMode}
          onSelectAll={selection.selectAll}
          onDeselectAll={selection.deselectAll}
          onDeleteSelected={() => {
            setBulkDeleteIsAll(false);
            setBulkDeleteIds(selection.selectedIdsList);
          }}
          onDeleteAll={() => {
            setBulkDeleteIsAll(true);
            setBulkDeleteIds(selection.selectableIds);
          }}
          onExportSelected={() => setIsBulkExportOpen(true)}
          disabled={isBulkDeleting}
          className={selection.isSelectionMode ? 'w-full' : undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4">
        {crons.map((cron) => {
          const isRunning =
            runningCronId === cron.id || cron.lastStatus === 'running';
          const humanSchedule = describeSchedule(cron.schedule, locale);
          const safeSources = Array.isArray(cron.sources) ? cron.sources : [];
          const isSelectable = cron.isOwner !== false;
          const isSelected = selection.selectedIds.has(cron.id);

          return (
            <div
              key={cron.id}
              onClick={(e) => {
                if (!selection.isSelectionMode) return;
                if (!isSelectable) return;
                selection.toggleItem(cron.id, e.shiftKey);
              }}
              className={cn(
                'p-5 rounded-2xl border transition-all duration-200',
                selection.isSelectionMode && isSelectable && 'cursor-pointer',
                isSelected
                  ? 'border-[#b8864d] bg-[#b8864d]/10 dark:bg-[#1e1711] ring-1 ring-[#b8864d]/40'
                  : cron.enabled
                    ? 'border-light-200 dark:border-[#251f19] bg-light-primary dark:bg-[#14110e] hover:border-[#b8864d]/50'
                    : 'border-light-200/60 dark:border-[#1e1814] bg-light-secondary/40 dark:bg-[#0e0c0a] opacity-75',
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                {/* Left side: Checkbox (in selection mode), Icon, Name, Waypoint, Schedule */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {selection.isSelectionMode && (
                    <button
                      type="button"
                      disabled={!isSelectable}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isSelectable)
                          selection.toggleItem(cron.id, e.shiftKey);
                      }}
                      title={
                        !isSelectable
                          ? t('bulkDelete.notOwnerTooltip') ||
                            'Only the owner or an administrator can delete this item.'
                          : undefined
                      }
                      className={cn(
                        'mt-2 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition',
                        !isSelectable
                          ? 'opacity-35 cursor-not-allowed border-light-300 dark:border-[#30271e]'
                          : isSelected
                            ? 'bg-[#b8864d] border-[#b8864d] text-[#0c0a09]'
                            : 'border-light-300 dark:border-[#3a3026] bg-light-secondary dark:bg-[#1b1612] hover:border-[#b8864d]',
                      )}
                    >
                      {isSelected && <Check size={13} strokeWidth={3} />}
                    </button>
                  )}

                  <div className="p-3 rounded-xl bg-light-secondary dark:bg-[#1e1915] border border-light-200/80 dark:border-[#30271e] text-[#b8864d] shrink-0 mt-0.5">
                    <Clock size={20} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-base font-semibold text-black dark:text-stone-100 truncate">
                        {cron.name}
                      </h3>

                      {/* Waypoint space badge */}
                      {showWaypointBadge && cron.waypointName && (
                        <Link
                          href={`/waypoints/${cron.waypointId}`}
                          onClick={(e) => {
                            if (selection.isSelectionMode) {
                              e.preventDefault();
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#b8864d]/10 text-[#b8864d] border border-[#b8864d]/25 hover:bg-[#b8864d]/20 transition"
                        >
                          <WaypointIcon name={cron.waypointIcon} size={12} />
                          <span>{cron.waypointName}</span>
                        </Link>
                      )}

                      {/* Enabled / Paused status badge */}
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          cron.enabled
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : 'bg-stone-500/10 text-stone-400 border-stone-500/20'
                        }`}
                      >
                        {cron.enabled
                          ? t('crons.enabled') || 'Active'
                          : t('crons.disabled') || 'Paused'}
                      </span>
                    </div>

                    {/* Prompt snippet */}
                    <p className="text-xs text-black/70 dark:text-stone-300 line-clamp-2 leading-relaxed mb-2 font-mono bg-light-secondary/40 dark:bg-[#0c0a09] p-2 rounded-xl border border-light-200/40 dark:border-[#221c16]">
                      &quot;{cron.prompt}&quot;
                    </p>

                    {/* Schedule, Model, and Run Metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-black/60 dark:text-stone-400">
                      {/* Schedule info */}
                      <span className="inline-flex items-center gap-1 font-medium text-[#b8864d]">
                        <Calendar size={12} />
                        <span>{humanSchedule}</span>
                      </span>

                      {/* AI Model Tag */}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-secondary dark:bg-[#1a1613] border border-light-200 dark:border-[#2b231b]">
                        <Cpu size={12} className="text-sky-500" />
                        <span>{cron.chatModelKey}</span>
                      </span>

                      {/* Sources Tag */}
                      {safeSources.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-secondary dark:bg-[#1a1613] border border-light-200 dark:border-[#2b231b]">
                          <Globe2 size={12} />
                          <span>
                            {safeSources
                              .map((s) => {
                                if (s === 'web')
                                  return t('focusModes.web') || 'Web';
                                if (s === 'academic')
                                  return t('focusModes.academic') || 'Academic';
                                if (s === 'discussions')
                                  return (
                                    t('focusModes.discussions') || 'Discussions'
                                  );
                                return s;
                              })
                              .join(', ')}
                          </span>
                        </span>
                      )}

                      {/* Last Run & Status */}
                      {cron.lastRunAt && (
                        <span className="inline-flex items-center gap-1">
                          <span>{t('crons.lastRunShort') || 'Last:'}</span>
                          <span className="font-medium text-black/80 dark:text-stone-300">
                            {formatTimeDifference(
                              new Date(),
                              cron.lastRunAt,
                              locale,
                            )}
                          </span>
                          {cron.lastStatus === 'success' && (
                            <CheckCircle2
                              size={13}
                              className="text-emerald-500 shrink-0"
                            />
                          )}
                          {cron.lastStatus === 'error' && (
                            <span
                              className="inline-flex items-center gap-0.5 text-red-500 font-semibold"
                              title={cron.lastError || ''}
                            >
                              <AlertCircle size={13} />
                              <span>{t('crons.statusError') || 'Error'}</span>
                            </span>
                          )}
                        </span>
                      )}

                      {/* Next Run */}
                      {cron.enabled && cron.nextRunAt && (
                        <span className="inline-flex items-center gap-1 text-black/50 dark:text-stone-500">
                          <span>• {t('crons.nextRunShort') || 'Next:'}</span>
                          <span className="font-medium text-black/70 dark:text-stone-300">
                            {formatTimeDifference(
                              new Date(),
                              cron.nextRunAt,
                              locale,
                            )}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right side: Action buttons */}
                {!selection.isSelectionMode && (
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {/* Link to last generated chat */}
                    {cron.lastChatId && (
                      <Link
                        href={`/c/${cron.lastChatId}`}
                        className="p-2 rounded-xl text-black/50 dark:text-stone-400 hover:text-[#b8864d] hover:bg-light-200 dark:hover:bg-[#1e1915] border border-light-200 dark:border-[#2b231b] transition flex items-center gap-1 text-xs"
                        title={
                          t('crons.viewLastChatTitle') ||
                          'View last generated chat'
                        }
                      >
                        <MessageSquare size={14} />
                        <span className="hidden md:inline">
                          {t('crons.lastChatLabel') || 'Last chat'}
                        </span>
                      </Link>
                    )}

                    {/* Run Now Button */}
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleRunNow(cron)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/30 hover:bg-[#b8864d]/25 active:scale-95 transition disabled:opacity-50"
                      title={t('crons.runNow') || 'Run Now'}
                    >
                      {isRunning ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Play size={13} className="fill-[#b8864d]" />
                      )}
                      <span>
                        {isRunning
                          ? t('crons.running') || 'Running...'
                          : t('crons.runNow') || 'Run Now'}
                      </span>
                    </button>

                    {/* Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(cron)}
                      title={
                        cron.enabled
                          ? t('crons.pauseTask') || 'Pause task'
                          : t('crons.enableTask') || 'Enable task'
                      }
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        cron.enabled
                          ? 'bg-[#b8864d]'
                          : 'bg-stone-300 dark:bg-stone-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          cron.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>

                    {/* Edit */}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCron(cron);
                        setIsEditDialogOpen(true);
                      }}
                      title={t('common.edit') || 'Edit'}
                      className="p-2 rounded-xl text-black/50 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200 dark:hover:bg-[#1e1915] border border-light-200 dark:border-[#2b231b] transition"
                    >
                      <Edit2 size={14} />
                    </button>

                    {/* Delete */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cron)}
                      title={t('common.delete') || 'Delete'}
                      className="p-2 rounded-xl text-black/50 dark:text-stone-400 hover:text-red-500 hover:bg-red-500/10 border border-light-200 dark:border-[#2b231b] transition"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bulk Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        isOpen={Boolean(bulkDeleteIds && bulkDeleteIds.length > 0)}
        onClose={() => setBulkDeleteIds(null)}
        onConfirm={handleConfirmBulkDelete}
        isDeleting={isBulkDeleting}
        title={
          bulkDeleteIsAll
            ? t('bulkDelete.confirmAllTitle', {
                count: bulkDeleteIds?.length || 0,
              }) || `Delete all ${bulkDeleteIds?.length || 0} item(s)?`
            : t('bulkDelete.confirmTitle', {
                count: bulkDeleteIds?.length || 0,
              }) || `Delete ${bulkDeleteIds?.length || 0} selected item(s)?`
        }
        description={
          t('bulkDelete.confirmDescCrons') ||
          'This action cannot be undone. Selected scheduled tasks will no longer run.'
        }
        deletingLabel={
          t('crons.deletingLabel') || t('bulkDelete.deleting') || 'Deleting...'
        }
      />

      {/* Bulk Export Dialog */}
      <BulkExportDialog
        isOpen={isBulkExportOpen}
        onClose={() => setIsBulkExportOpen(false)}
        selectedCount={selection.selectedCount}
        itemType="crons"
        items={selectedCronItems}
        title="Scheduled Tasks"
      />

      {/* Edit Cron Dialog */}
      <CreateEditCronDialog
        isOpen={isEditDialogOpen}
        setIsOpen={setIsEditDialogOpen}
        cron={editingCron}
        fixedWaypointId={fixedWaypointId}
        onSaved={handleSaved}
        onRequireLogin={onRequireLogin}
      />

      {/* Delete Confirmation Dialog */}
      <Transition appear show={Boolean(deleteTarget)} as={Fragment}>
        <Dialog
          as="div"
          className="relative z-50"
          onClose={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <DialogBackdrop className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity" />
          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <TransitionChild
                as={Fragment}
                enter="ease-out duration-200"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-150"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <DialogPanel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-light-primary dark:bg-[#14110f] border border-light-200 dark:border-[#2e261e] p-6 text-left align-middle shadow-2xl transition-all">
                  <DialogTitle className="text-base font-semibold text-black dark:text-stone-100">
                    {t('crons.confirmDeleteTitle') ||
                      'Are you sure you want to delete this schedule?'}
                  </DialogTitle>
                  <p className="mt-2 text-xs text-black/60 dark:text-stone-400 leading-relaxed">
                    {t('crons.confirmDeleteDesc') ||
                      'This action cannot be undone. The scheduled task will no longer run.'}
                  </p>
                  <div className="mt-6 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setDeleteTarget(null)}
                      className="px-4 py-2 text-xs font-medium rounded-xl text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200 dark:hover:bg-[#201b16] transition"
                    >
                      {t('common.cancel') || 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={confirmDelete}
                      className="px-4 py-2 text-xs font-medium rounded-xl bg-red-500 hover:bg-red-600 text-white transition active:scale-95 disabled:opacity-50"
                    >
                      {isDeleting
                        ? t('crons.deletingLabel') || 'Deleting...'
                        : t('common.delete') || 'Delete'}
                    </button>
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

export default CronList;
