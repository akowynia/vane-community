'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Files,
  FileText,
  FileCheck2,
  Code2,
  GitBranch,
  FileSpreadsheet,
  Presentation,
  Globe,
  Database,
  FileType2,
  Plus,
  Upload,
  Archive,
  Copy,
  Check,
  Trash2,
  History,
  Eye,
  Pencil,
  SlidersHorizontal,
  MessageSquarePlus,
  PanelLeftClose,
  RotateCcw,
  Save,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ArtifactKind,
  ArtifactMode,
  ChatArtifactRecord,
  ChatArtifactVersionRecord,
  DocxStyleConfig,
} from '@/lib/types';
import {
  ARTIFACT_MODES,
  ARTIFACT_QUICK_TRANSFORMS,
  getArtifactModeConfig,
} from '@/lib/artifacts/modes';
import { useChat } from '@/lib/hooks/useChat';
import { useTranslation } from '@/lib/i18n';
import { computeLineDiff, getDiffStats } from '@/lib/scratchpad/diff';
import { cn } from '@/lib/utils';
import ArtifactExportMenu from './ArtifactExportMenu';
import ArtifactPreviewRenderer from './ArtifactPreviewRenderer';
import ArtifactStyleSettingsForm from './ArtifactStyleSettingsForm';

const kindMeta: Record<
  ArtifactKind,
  { label: string; badge: string; icon: React.ComponentType<any> }
> = {
  note: { label: 'Note', badge: 'MD', icon: FileText },
  docx: { label: 'Word Document', badge: 'DOCX', icon: FileCheck2 },
  spreadsheet: { label: 'Spreadsheet', badge: 'XLSX', icon: FileSpreadsheet },
  presentation: { label: 'Presentation', badge: 'PPTX', icon: Presentation },
  pdf: { label: 'PDF Document', badge: 'PDF', icon: FileType2 },
  html: { label: 'HTML Report', badge: 'HTML', icon: Globe },
  data: { label: 'Structured Data', badge: 'DATA', icon: Database },
  code: { label: 'Code', badge: 'CODE', icon: Code2 },
  diagram: { label: 'Diagram', badge: 'DIAG', icon: GitBranch },
  table: { label: 'Table', badge: 'CSV', icon: FileSpreadsheet },
};

export const ChatArtifactsPanel: React.FC<{ mobileDrawer?: boolean }> = ({
  mobileDrawer = false,
}) => {
  const {
    chatId,
    loading: isAiGenerating,
    artifacts,
    streamingArtifact,
    activeArtifactId,
    setActiveArtifactId,
    setTargetArtifactId,
    setArtifactsPanelOpen,
    refreshArtifacts,
    sendMessage,
  } = useChat();
  const { t } = useTranslation();

  const displayArtifacts: ChatArtifactRecord[] = useMemo(() => {
    if (!streamingArtifact) return artifacts;
    const exists = artifacts.some((a) => a.id === streamingArtifact.id);
    if (exists) {
      return artifacts.map((a) =>
        a.id === streamingArtifact.id ? streamingArtifact : a,
      );
    }
    return [streamingArtifact, ...artifacts];
  }, [artifacts, streamingArtifact]);

  const previewScrollRef = useRef<HTMLDivElement | null>(null);

  const [viewMode, setViewMode] = useState<
    'preview' | 'edit' | 'settings' | 'history'
  >('preview');
  const [versions, setVersions] = useState<ChatArtifactVersionRecord[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [selectedDiffVersionId, setSelectedDiffVersionId] = useState<
    string | null
  >(null);

  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState<ArtifactMode>('report');
  const [newKind, setNewKind] = useState<ArtifactKind>('docx');

  const activeArtifact: ChatArtifactRecord | null = useMemo(() => {
    if (!displayArtifacts.length) return null;
    return (
      displayArtifacts.find((a) => a.id === activeArtifactId) ||
      displayArtifacts[0] ||
      null
    );
  }, [displayArtifacts, activeArtifactId]);

  const isActiveArtifactStreaming = Boolean(
    streamingArtifact && activeArtifact?.id === streamingArtifact.id,
  );

  useEffect(() => {
    if (isActiveArtifactStreaming && viewMode !== 'preview') {
      setViewMode('preview');
    }
  }, [isActiveArtifactStreaming, viewMode]);

  useEffect(() => {
    if (isActiveArtifactStreaming && previewScrollRef.current) {
      const el = previewScrollRef.current;
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
      if (nearBottom) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [isActiveArtifactStreaming, activeArtifact?.content]);

  useEffect(() => {
    if (activeArtifact) {
      setEditTitle(activeArtifact.title);
      setEditContent(activeArtifact.content);
    } else {
      setEditTitle('');
      setEditContent('');
    }
  }, [
    activeArtifact?.id,
    activeArtifact?.currentVersion,
    activeArtifact?.content,
    activeArtifact?.title,
  ]);

  const loadVersions = useCallback(async (artifactId: string) => {
    setLoadingVersions(true);
    try {
      const res = await fetch(`/api/artifacts/${artifactId}`);
      if (res.ok) {
        const data = await res.json();
        const list: ChatArtifactVersionRecord[] = Array.isArray(data.versions)
          ? data.versions
          : [];
        setVersions(list);
        if (list.length > 0) {
          setSelectedDiffVersionId(list[0].id);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch artifact versions:', err);
    } finally {
      setLoadingVersions(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'history' && activeArtifact?.id) {
      loadVersions(activeArtifact.id);
    }
  }, [
    viewMode,
    activeArtifact?.id,
    activeArtifact?.currentVersion,
    loadVersions,
  ]);

  const handleModeChangeInCreator = (mode: ArtifactMode) => {
    setNewMode(mode);
    const cfg = getArtifactModeConfig(mode);
    setNewKind(cfg.defaultKind);
  };

  const handleCreateArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatId || !newTitle.trim()) return;
    const modeCfg = getArtifactModeConfig(newMode);
    try {
      const res = await fetch(`/api/chats/${chatId}/artifacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          kind: newKind,
          mode: newMode,
          targetFormat: modeCfg.defaultFormat,
          content: modeCfg.starterTemplate(newTitle.trim()),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to create artifact');
      }
      const data = await res.json();
      await refreshArtifacts(chatId);
      if (data.artifact?.id) {
        setActiveArtifactId(data.artifact.id);
      }
      setIsCreating(false);
      setNewTitle('');
      setViewMode('edit');
      toast.success(t('artifacts.createdSuccess') || 'Artifact created');
    } catch (err: any) {
      toast.error(err?.message || 'Error creating artifact');
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !chatId) return;

    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/chats/${chatId}/artifacts/import`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Import failed');
      }
      await refreshArtifacts(chatId);
      if (data.artifact?.id) {
        setActiveArtifactId(data.artifact.id);
      }
      setViewMode('preview');
      toast.success(
        t('artifacts.importedSuccess') || 'File imported as artifact',
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to import file');
    } finally {
      setImporting(false);
    }
  };

  const handleExportChatBundle = async () => {
    if (!chatId || artifacts.length === 0 || exportingZip) return;
    setExportingZip(true);
    try {
      const res = await fetch('/api/artifacts/export-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, format: 'native' }),
      });
      if (!res.ok) {
        throw new Error('Bundle export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vane-artifacts-bundle.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t('artifacts.bundleExported') || 'Downloaded ZIP bundle');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export ZIP bundle');
    } finally {
      setExportingZip(false);
    }
  };

  const handleSaveManualEdit = async () => {
    if (!activeArtifact || isAiGenerating || isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/artifacts/${activeArtifact.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim() || activeArtifact.title,
          content: editContent,
          expectedVersion: activeArtifact.currentVersion,
          summary: 'Manual edit',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to save changes');
      }
      await refreshArtifacts(chatId);
      toast.success(t('artifacts.savedSuccess') || 'Saved new version');
      setViewMode('preview');
    } catch (err: any) {
      toast.error(err?.message || 'Error saving artifact');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveStyleSettings = async (payload: {
    mode: ArtifactMode;
    docxStyleConfig: DocxStyleConfig;
  }) => {
    if (!activeArtifact) return;
    const res = await fetch(`/api/artifacts/${activeArtifact.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metadataOnly: true,
        mode: payload.mode,
        docxStyleConfig: payload.docxStyleConfig,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err.message || 'Failed to save settings');
      return;
    }
    await refreshArtifacts(chatId);
    toast.success(t('artifacts.settingsSaved') || 'Document settings saved');
    setViewMode('preview');
  };

  const handleQuickTransform = async (transformId: string) => {
    if (!activeArtifact || isAiGenerating) return;
    const tr = ARTIFACT_QUICK_TRANSFORMS.find((x) => x.id === transformId);
    if (!tr) return;
    await sendMessage(
      `${tr.instruction} (Target artifact: "${activeArtifact.title}")`,
      undefined,
      false,
      undefined,
      undefined,
      {
        targetArtifactId: activeArtifact.id,
        mode: tr.targetMode || activeArtifact.mode || 'general',
        kind: tr.targetKind || activeArtifact.kind,
        skipClarification: true,
      },
    );
  };

  const handleRevertVersion = async (versionId: string) => {
    if (!activeArtifact || isAiGenerating) return;
    try {
      const res = await fetch(
        `/api/artifacts/${activeArtifact.id}/versions/${versionId}/revert`,
        { method: 'POST' },
      );
      if (!res.ok) {
        throw new Error('Failed to revert version');
      }
      await refreshArtifacts(chatId);
      await loadVersions(activeArtifact.id);
      toast.success(t('artifacts.revertedSuccess') || 'Version restored');
      setViewMode('preview');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to revert version');
    }
  };

  const handleDeleteArtifact = async (artifactId: string) => {
    if (isAiGenerating) return;
    try {
      const res = await fetch(`/api/artifacts/${artifactId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Failed to delete artifact');
      }
      await refreshArtifacts(chatId);
      toast.success(t('artifacts.deletedSuccess') || 'Artifact deleted');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete artifact');
    }
  };

  const handleCopy = () => {
    if (!activeArtifact) return;
    navigator.clipboard.writeText(activeArtifact.content || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const selectedVersionObj = useMemo(
    () => versions.find((v) => v.id === selectedDiffVersionId) || versions[0],
    [versions, selectedDiffVersionId],
  );

  const previousVersionObj = useMemo(() => {
    if (!selectedVersionObj) return null;
    const idx = versions.findIndex((v) => v.id === selectedVersionObj.id);
    return idx >= 0 && idx + 1 < versions.length ? versions[idx + 1] : null;
  }, [versions, selectedVersionObj]);

  const diffLines = useMemo(() => {
    if (!selectedVersionObj) return [];
    return computeLineDiff(
      previousVersionObj?.content || '',
      selectedVersionObj.content || '',
    );
  }, [selectedVersionObj, previousVersionObj]);

  const diffStats = useMemo(() => getDiffStats(diffLines), [diffLines]);

  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border border-light-200 dark:border-[#2b241d] bg-light-secondary/95 dark:bg-[#110e0c]/95 backdrop-blur-md shadow-xl overflow-hidden',
        mobileDrawer
          ? 'h-full rounded-none border-y-0 border-l-0'
          : 'h-[calc(100vh-7rem)]',
      )}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-light-200 dark:border-[#251f19] flex items-center justify-between gap-2 shrink-0 bg-light-primary/60 dark:bg-[#161310]">
        <div className="flex items-center gap-2 min-w-0">
          <Files className="w-4 h-4 text-[#b8864d] shrink-0" />
          <span className="text-xs font-semibold text-black dark:text-stone-100 truncate">
            {t('artifacts.panelTitle') || 'Artifacts'}
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider shrink-0">
            {t('common.beta') || 'BETA'}
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[#b8864d]/20 text-[#b8864d] font-semibold">
            {displayArtifacts.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.md,.txt,.csv,.tsv,.json,.yaml,.yml,.xml,.html,.svg,.mmd,.ts,.tsx,.js,.py,.sql,.sh,.css"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            disabled={isAiGenerating || !chatId || importing}
            onClick={() => fileInputRef.current?.click()}
            title={
              t('artifacts.importFile') || 'Import File (.docx, .csv, .md...)'
            }
            className="p-1.5 rounded-lg text-black/70 dark:text-stone-300 hover:bg-light-200 dark:hover:bg-[#221c16] hover:text-[#b8864d] disabled:opacity-40 transition"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
          </button>
          {artifacts.length > 1 && (
            <button
              type="button"
              disabled={exportingZip}
              onClick={handleExportChatBundle}
              title={t('artifacts.downloadBundleZip') || 'Download All (.zip)'}
              className="p-1.5 rounded-lg text-black/70 dark:text-stone-300 hover:bg-light-200 dark:hover:bg-[#221c16] hover:text-[#b8864d] disabled:opacity-40 transition"
            >
              {exportingZip ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
            </button>
          )}
          <button
            type="button"
            disabled={isAiGenerating || !chatId}
            onClick={() => setIsCreating((v) => !v)}
            title={t('artifacts.newArtifact') || 'New Artifact'}
            className="p-1.5 rounded-lg text-black/70 dark:text-stone-300 hover:bg-light-200 dark:hover:bg-[#221c16] hover:text-[#b8864d] disabled:opacity-40 transition"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setArtifactsPanelOpen(false)}
            title={t('common.close') || 'Close'}
            className="p-1.5 rounded-lg text-black/60 dark:text-stone-400 hover:bg-light-200 dark:hover:bg-[#221c16] transition"
          >
            {mobileDrawer ? (
              <X className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Inline New Artifact Form */}
      {isCreating && (
        <form
          onSubmit={handleCreateArtifact}
          className="p-3 border-b border-light-200 dark:border-[#251f19] bg-[#b8864d]/[0.06] space-y-2 shrink-0"
        >
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={
              t('artifacts.newTitlePlaceholder') || 'Artifact title...'
            }
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={newMode}
              onChange={(e) =>
                handleModeChangeInCreator(e.target.value as ArtifactMode)
              }
              className="px-2 py-1.5 text-xs rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
            >
              {ARTIFACT_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(m.labelKey) || m.label}
                </option>
              ))}
            </select>
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as ArtifactKind)}
              className="px-2 py-1.5 text-xs rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
            >
              <option value="docx">Word (.docx)</option>
              <option value="note">Markdown (.md)</option>
              <option value="spreadsheet">Excel (.xlsx)</option>
              <option value="presentation">Slides (.pptx)</option>
              <option value="pdf">PDF Print (.pdf)</option>
              <option value="html">HTML Report</option>
              <option value="table">Table (CSV)</option>
              <option value="data">JSON / YAML</option>
              <option value="diagram">Diagram</option>
              <option value="code">Code</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#b8864d] text-stone-950 hover:brightness-110 transition"
            >
              {t('common.add') || 'Create'}
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {displayArtifacts.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="p-3 rounded-2xl bg-[#b8864d]/10 text-[#b8864d]">
            <Files className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-black dark:text-stone-200">
              {t('artifacts.emptyTitle') || 'No artifacts in this chat yet'}
            </p>
            <p className="text-[11px] text-black/55 dark:text-stone-400 leading-relaxed max-w-[240px]">
              {t('artifacts.emptyDescription') ||
                'Ask the chat to create a report, statement, Excel sheet, slides, or code — or click + / import above.'}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Artifact Tabs */}
          <div className="px-2.5 py-2 border-b border-light-200 dark:border-[#251f19] flex items-center gap-1.5 overflow-x-auto shrink-0 [scrollbar-width:none]">
            {displayArtifacts.map((art) => {
              const meta = kindMeta[art.kind] || kindMeta.note;
              const Icon = meta.icon;
              const isActive = activeArtifact?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setActiveArtifactId(art.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border shrink-0 max-w-[175px] transition',
                    isActive
                      ? 'border-[#b8864d]/70 bg-[#b8864d]/15 text-black dark:text-[#f3d5ab] font-medium'
                      : 'border-transparent text-black/65 dark:text-stone-400 hover:bg-light-200/70 dark:hover:bg-[#1c1713]',
                  )}
                >
                  <Icon className="w-3.5 h-3.5 text-[#b8864d] shrink-0" />
                  <span className="truncate">{art.title}</span>
                  <span className="text-[9px] font-mono opacity-75 shrink-0">
                    v{art.currentVersion}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Artifact Toolbar */}
          {activeArtifact && (
            <div className="px-3 py-2 border-b border-light-200 dark:border-[#251f19] space-y-2 shrink-0 bg-light-primary/30 dark:bg-[#14110e]">
              {/* Row 1: Segmented View Switcher */}
              <div className="grid grid-cols-4 gap-0.5 bg-light-200/60 dark:bg-[#1d1814] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  title={t('artifacts.tabPreview') || 'Preview'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition truncate',
                    viewMode === 'preview'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                  )}
                >
                  <Eye className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {t('artifacts.tabPreview') || 'Preview'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  title={t('common.edit') || 'Edit'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition truncate',
                    viewMode === 'edit'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                  )}
                >
                  <Pencil className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t('common.edit') || 'Edit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('settings')}
                  title={t('artifacts.tabSettings') || 'Style & Metadata'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition truncate',
                    viewMode === 'settings'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                  )}
                >
                  <SlidersHorizontal className="w-3 h-3 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('history')}
                  title={t('artifacts.tabHistory') || 'History'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition truncate',
                    viewMode === 'history'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200',
                  )}
                >
                  <History className="w-3 h-3 shrink-0" />
                </button>
              </div>

              {/* Row 2: Actions Bar */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isAiGenerating}
                  onClick={() => {
                    setTargetArtifactId(activeArtifact.id);
                    toast.info(
                      t('artifacts.targetSelectedToast', {
                        title: activeArtifact.title,
                      }) ||
                        `Targeting "${activeArtifact.title}" for your next chat prompt`,
                    );
                  }}
                  title={
                    t('artifacts.updateViaChat') || 'Update via chat prompt'
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 disabled:opacity-40 transition truncate"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {t('artifacts.askChat') || 'Edit in Chat'}
                  </span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    title={t('common.copy') || 'Copy'}
                    className="p-1.5 rounded-lg text-black/65 dark:text-stone-300 hover:bg-light-200 dark:hover:bg-[#221c16] transition"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <ArtifactExportMenu
                    artifact={activeArtifact}
                    compact
                    align="right"
                  />

                  <button
                    type="button"
                    disabled={isAiGenerating}
                    onClick={() => handleDeleteArtifact(activeArtifact.id)}
                    title={t('common.delete') || 'Delete'}
                    className="p-1.5 rounded-lg text-black/50 dark:text-stone-400 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Quick AI Transforms */}
          {activeArtifact && viewMode === 'preview' && (
            <div className="px-3 py-2 border-b border-light-200 dark:border-[#251f19] flex flex-wrap items-center gap-1.5 shrink-0 bg-light-primary/20 dark:bg-[#0e0c0a]">
              <Sparkles className="w-3 h-3 text-[#b8864d] shrink-0" />
              {ARTIFACT_QUICK_TRANSFORMS.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  disabled={isAiGenerating}
                  onClick={() => handleQuickTransform(tr.id)}
                  className="px-2 py-0.5 rounded-md text-[10.5px] font-medium border border-light-200 dark:border-[#2a231c] bg-light-primary dark:bg-[#161310] text-black/75 dark:text-stone-300 hover:border-[#b8864d]/70 hover:text-[#b8864d] disabled:opacity-40 transition"
                >
                  {t(tr.labelKey) || tr.fallbackLabel}
                </button>
              ))}
            </div>
          )}

          {/* AI Lock / Live Writing Banner */}
          {isAiGenerating && (
            <div className="px-3 py-1.5 bg-[#b8864d]/15 border-b border-[#b8864d]/25 flex items-center gap-2 text-[11px] text-[#b8864d] font-medium shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                {isActiveArtifactStreaming
                  ? t('artifacts.liveWritingBanner') ||
                    'Writing document live...'
                  : t('artifacts.aiUpdatingLock') ||
                    'AI is processing — editing locked'}
              </span>
            </div>
          )}

          {/* Body */}
          <div
            ref={previewScrollRef}
            className="flex-1 overflow-y-auto p-3.5 min-h-0"
          >
            {viewMode === 'preview' && activeArtifact && (
              <ArtifactPreviewRenderer
                artifact={activeArtifact}
                isStreaming={isActiveArtifactStreaming}
              />
            )}

            {viewMode === 'edit' && activeArtifact && (
              <div className="flex flex-col h-full space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={isAiGenerating}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 disabled:opacity-60 focus:outline-none focus:border-[#b8864d]"
                  />
                  <button
                    type="button"
                    disabled={isAiGenerating || isSaving}
                    onClick={handleSaveManualEdit}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 disabled:opacity-40 transition shrink-0"
                  >
                    {isAiGenerating ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{t('common.save') || 'Save'}</span>
                  </button>
                </div>
                <textarea
                  readOnly={isAiGenerating}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className={cn(
                    'flex-1 w-full min-h-[260px] p-3 text-xs font-mono leading-relaxed rounded-xl border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 resize-none focus:outline-none focus:border-[#b8864d]',
                    isAiGenerating && 'opacity-70 cursor-not-allowed',
                  )}
                />
              </div>
            )}

            {viewMode === 'settings' && activeArtifact && (
              <ArtifactStyleSettingsForm
                artifact={activeArtifact}
                disabled={isAiGenerating}
                onSave={handleSaveStyleSettings}
              />
            )}

            {viewMode === 'history' && activeArtifact && (
              <div className="space-y-3">
                {loadingVersions ? (
                  <div className="flex items-center justify-center py-8 text-xs text-stone-500">
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    {t('common.loading') || 'Loading...'}
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      {versions.map((ver) => {
                        const isSelected = selectedVersionObj?.id === ver.id;
                        return (
                          <div
                            key={ver.id}
                            onClick={() => setSelectedDiffVersionId(ver.id)}
                            className={cn(
                              'p-2.5 rounded-xl border cursor-pointer transition flex items-center justify-between gap-2',
                              isSelected
                                ? 'border-[#b8864d] bg-[#b8864d]/10'
                                : 'border-light-200 dark:border-[#251f19] hover:border-[#b8864d]/40',
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono font-bold text-[#b8864d]">
                                  v{ver.versionNumber}
                                </span>
                                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5 text-stone-600 dark:text-stone-400">
                                  {ver.author}
                                </span>
                                <span className="text-[10px] text-stone-500 truncate">
                                  {new Date(ver.createdAt).toLocaleString()}
                                </span>
                              </div>
                              {ver.summary && (
                                <p className="text-[11px] text-black/70 dark:text-stone-300 truncate mt-0.5">
                                  {ver.summary}
                                </p>
                              )}
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <ArtifactExportMenu
                                artifact={activeArtifact}
                                versionId={ver.id}
                                compact
                              />
                              {ver.versionNumber !==
                                activeArtifact.currentVersion && (
                                <button
                                  type="button"
                                  disabled={isAiGenerating}
                                  onClick={() => handleRevertVersion(ver.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 disabled:opacity-40"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>
                                    {t('artifacts.restore') || 'Restore'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {selectedVersionObj && (
                      <div className="rounded-xl border border-light-200 dark:border-[#251f19] overflow-hidden">
                        <div className="px-3 py-1.5 bg-light-200/50 dark:bg-[#191512] border-b border-light-200 dark:border-[#251f19] flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-black dark:text-stone-200">
                            {t('artifacts.diffTitle') || 'Diff'} (v
                            {previousVersionObj?.versionNumber || 0} → v
                            {selectedVersionObj.versionNumber})
                          </span>
                          <span className="font-mono">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              +{diffStats.added}
                            </span>{' '}
                            <span className="text-red-500 dark:text-red-400">
                              -{diffStats.removed}
                            </span>
                          </span>
                        </div>
                        <div className="max-h-64 overflow-auto font-mono text-[11px] bg-light-primary dark:bg-[#0b0908] divide-y divide-black/[0.03] dark:divide-white/[0.03]">
                          {diffLines.map((line, i) => (
                            <div
                              key={i}
                              className={cn(
                                'px-2.5 py-0.5 whitespace-pre-wrap break-all',
                                line.type === 'added' &&
                                  'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
                                line.type === 'removed' &&
                                  'bg-red-500/15 text-red-700 dark:text-red-300 line-through',
                                line.type === 'unchanged' &&
                                  'text-black/60 dark:text-stone-400',
                              )}
                            >
                              <span className="inline-block w-4 select-none opacity-60">
                                {line.type === 'added'
                                  ? '+'
                                  : line.type === 'removed'
                                    ? '-'
                                    : ' '}
                              </span>
                              {line.content}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default ChatArtifactsPanel;
