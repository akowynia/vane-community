'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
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
  Search,
  Trash2,
  ExternalLink,
  Eye,
  X,
  History,
  RotateCcw,
  Loader2,
  Clock,
  MessageSquare,
  SlidersHorizontal,
  Archive,
  CheckSquare,
  Square,
  Sparkles,
  FlaskConical,
  Settings,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ArtifactKind,
  ArtifactMode,
  ChatArtifactRecord,
  ChatArtifactVersionRecord,
  DocxStyleConfig,
} from '@/lib/types';
import { ARTIFACT_MODES, getArtifactModeConfig } from '@/lib/artifacts/modes';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import ArtifactExportMenu from '@/components/Artifacts/ArtifactExportMenu';
import ArtifactPreviewRenderer from '@/components/Artifacts/ArtifactPreviewRenderer';
import ArtifactStyleSettingsForm from '@/components/Artifacts/ArtifactStyleSettingsForm';
import { getEnableArtifactsBeta } from '@/lib/config/clientRegistry';
import AuthGateScreen from '@/components/Auth/AuthGateScreen';

type ArtifactWithChat = ChatArtifactRecord & { chatTitle?: string };

const kindIcon = (kind: ArtifactKind) => {
  switch (kind) {
    case 'docx':
      return FileCheck2;
    case 'code':
      return Code2;
    case 'diagram':
      return GitBranch;
    case 'table':
    case 'spreadsheet':
      return FileSpreadsheet;
    case 'presentation':
      return Presentation;
    case 'html':
      return Globe;
    case 'data':
      return Database;
    case 'pdf':
      return FileType2;
    case 'note':
    default:
      return FileText;
  }
};

const ArtifactsHubPage = () => {
  const { t } = useTranslation();
  const [artifactsBetaEnabled, setArtifactsBetaEnabled] = useState(false);
  const [flagChecked, setFlagChecked] = useState(false);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [canAccessArtifacts, setCanAccessArtifacts] = useState(false);
  const [artifacts, setArtifacts] = useState<ArtifactWithChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'version'>(
    'updated',
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bundleFormat, setBundleFormat] = useState<
    'native' | 'docx' | 'xlsx' | 'pptx' | 'html' | 'md'
  >('native');
  const [exportingBundle, setExportingBundle] = useState(false);

  const [selectedArtifact, setSelectedArtifact] =
    useState<ArtifactWithChat | null>(null);
  const [versions, setVersions] = useState<ChatArtifactVersionRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [modalTab, setModalTab] = useState<'preview' | 'settings' | 'history'>(
    'preview',
  );

  const fetchArtifacts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/artifacts');
      if (res.ok) {
        const data = await res.json();
        setArtifacts(Array.isArray(data.artifacts) ? data.artifacts : []);
      } else if (res.status === 401) {
        setArtifacts([]);
      }
    } catch (err) {
      console.error('Failed to fetch artifacts:', err);
      toast.error(t('common.error') || 'Failed to load artifacts');
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const syncFlag = () => {
      setArtifactsBetaEnabled(getEnableArtifactsBeta());
      setFlagChecked(true);
    };
    syncFlag();
    window.addEventListener('client-config-changed', syncFlag);
    window.addEventListener('storage', syncFlag);
    return () => {
      window.removeEventListener('client-config-changed', syncFlag);
      window.removeEventListener('storage', syncFlag);
    };
  }, []);

  const syncAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        const allowed =
          data.instanceMode === 'single' ||
          Boolean(data.user && data.user.role !== 'guest');
        setCanAccessArtifacts(allowed);
      } else {
        setCanAccessArtifacts(false);
      }
    } catch {
      setCanAccessArtifacts(false);
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    void syncAuth();
    const handleAuthChanged = () => {
      void syncAuth();
    };
    window.addEventListener('auth-changed', handleAuthChanged);
    return () => {
      window.removeEventListener('auth-changed', handleAuthChanged);
    };
  }, [syncAuth]);

  useEffect(() => {
    if (!authLoaded) return;
    if (!canAccessArtifacts) {
      setArtifacts([]);
      setLoading(false);
      return;
    }
    if (flagChecked && artifactsBetaEnabled) {
      fetchArtifacts();
    } else if (flagChecked && !artifactsBetaEnabled) {
      setLoading(false);
    }
  }, [
    authLoaded,
    canAccessArtifacts,
    flagChecked,
    artifactsBetaEnabled,
    fetchArtifacts,
  ]);

  const openInspector = async (art: ArtifactWithChat) => {
    setSelectedArtifact(art);
    setModalTab('preview');
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/artifacts/${art.id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.artifact) {
          setSelectedArtifact({ ...art, ...data.artifact });
        }
        setVersions(Array.isArray(data.versions) ? data.versions : []);
      }
    } catch (err) {
      console.warn('Failed to fetch artifact details:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/artifacts/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setArtifacts((prev) => prev.filter((a) => a.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (selectedArtifact?.id === id) {
        setSelectedArtifact(null);
      }
      toast.success(t('artifacts.deletedSuccess') || 'Artifact deleted');
    } catch {
      toast.error(t('common.error') || 'Failed to delete artifact');
    }
  };

  const handleRevert = async (artifactId: string, versionId: string) => {
    try {
      const res = await fetch(
        `/api/artifacts/${artifactId}/versions/${versionId}/revert`,
        { method: 'POST' },
      );
      if (!res.ok) throw new Error('Revert failed');
      await fetchArtifacts();
      if (selectedArtifact) {
        await openInspector(selectedArtifact);
      }
      toast.success(t('artifacts.revertedSuccess') || 'Version restored');
    } catch {
      toast.error(t('common.error') || 'Failed to restore version');
    }
  };

  const handleSaveSettings = async (payload: {
    mode: ArtifactMode;
    docxStyleConfig: DocxStyleConfig;
  }) => {
    if (!selectedArtifact) return;
    const res = await fetch(`/api/artifacts/${selectedArtifact.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metadataOnly: true,
        mode: payload.mode,
        docxStyleConfig: payload.docxStyleConfig,
      }),
    });
    if (!res.ok) {
      toast.error(t('common.error') || 'Failed to save settings');
      return;
    }
    const data = await res.json();
    if (data.artifact) {
      setSelectedArtifact((prev) =>
        prev ? { ...prev, ...data.artifact } : null,
      );
    }
    await fetchArtifacts();
    toast.success(t('artifacts.settingsSaved') || 'Document settings saved');
    setModalTab('preview');
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkExportZip = async () => {
    if (selectedIds.size === 0 || exportingBundle) return;
    setExportingBundle(true);
    try {
      const res = await fetch('/api/artifacts/export-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artifactIds: Array.from(selectedIds),
          format: bundleFormat,
        }),
      });
      if (!res.ok) throw new Error('Bundle export failed');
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
    } catch {
      toast.error(t('common.error') || 'Failed to export ZIP bundle');
    } finally {
      setExportingBundle(false);
    }
  };

  const filteredArtifacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = artifacts.filter((art) => {
      if (kindFilter !== 'all' && art.kind !== kindFilter) return false;
      if (modeFilter !== 'all' && (art.mode || 'general') !== modeFilter)
        return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        (art.chatTitle && art.chatTitle.toLowerCase().includes(q)) ||
        (art.content || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'version') return b.currentVersion - a.currentVersion;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [artifacts, kindFilter, modeFilter, searchQuery, sortBy]);

  const filterKinds: Array<{ id: string; label: string }> = [
    { id: 'all', label: t('common.all') || 'All' },
    { id: 'docx', label: 'DOCX' },
    { id: 'spreadsheet', label: 'XLSX' },
    { id: 'presentation', label: 'PPTX' },
    { id: 'note', label: t('artifacts.kindNote') || 'Notes' },
    { id: 'table', label: t('artifacts.kindTable') || 'Tables' },
    { id: 'html', label: 'HTML' },
    { id: 'data', label: 'JSON/YAML' },
    { id: 'code', label: t('artifacts.kindCode') || 'Code' },
    { id: 'diagram', label: t('artifacts.kindDiagram') || 'Diagrams' },
  ];

  const featuredModes: ArtifactMode[] = [
    'statement',
    'report',
    'specification',
    'protocol',
    'proposal',
    'audit',
    'spreadsheet',
    'presentation',
  ];

  if (!flagChecked || !authLoaded) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-[#b8864d]" />
      </div>
    );
  }

  if (!canAccessArtifacts) {
    return <AuthGateScreen onLoginSuccess={syncAuth} />;
  }

  if (!artifactsBetaEnabled) {
    return (
      <div className="flex items-center justify-center min-h-[65vh] px-4">
        <div className="max-w-md w-full rounded-2xl border border-amber-500/25 bg-light-secondary/90 dark:bg-[#14110e]/90 p-6 sm:p-8 text-center shadow-xl space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2">
              <h1 className="text-lg font-semibold text-black dark:text-stone-100">
                {t('artifacts.betaDisabledTitle') ||
                  'Chat Artifacts is a Beta Feature'}
              </h1>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">
                {t('common.beta') || 'BETA'}
              </span>
            </div>
            <p className="text-xs text-black/65 dark:text-stone-400 leading-relaxed">
              {t('artifacts.betaDisabledDesc') ||
                'Enable Chat Artifacts & Document Studio in Settings -> Beta Options to create, preview, and export structured documents.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('open-settings', {
                    detail: { section: 'beta' },
                  }),
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#b8864d] hover:brightness-110 text-stone-950 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>
                {t('artifacts.openBetaSettings') || 'Open Beta Settings'}
              </span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#181513] text-black/80 dark:text-stone-200 hover:border-[#b8864d]/50 transition"
            >
              <span>{t('common.back') || 'Back to Home'}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-200 dark:border-[#251f19] pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/30">
            <Files className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold text-black dark:text-stone-100">
                {t('artifacts.hubTitle') || 'All Artifacts'}
              </h1>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">
                {t('common.beta') || 'BETA'}
              </span>
            </div>
            <p className="text-xs text-black/60 dark:text-stone-400 mt-0.5">
              {t('artifacts.hubSubtitle') ||
                'Browse, preview, customize styles, and export files across all modes and formats.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="text-xs font-mono px-3 py-1.5 rounded-xl bg-light-secondary dark:bg-[#161310] border border-light-200 dark:border-[#2a231c] text-black/70 dark:text-stone-300">
            {filteredArtifacts.length} / {artifacts.length}
          </div>
        </div>
      </div>

      {/* Quick Create in Mode Strip */}
      <div className="rounded-2xl border border-[#b8864d]/30 bg-[#b8864d]/[0.06] p-3.5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-black dark:text-stone-100">
          <Sparkles className="w-4 h-4 text-[#b8864d]" />
          <span>
            {t('artifacts.quickStartModeTitle') ||
              'Start Creating a New Document in Mode'}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {featuredModes.map((mId) => {
            const cfg = getArtifactModeConfig(mId);
            return (
              <Link
                key={mId}
                href={`/?artifactMode=${cfg.id}&artifactFormat=${cfg.defaultFormat}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#14110e] hover:border-[#b8864d] text-black/85 dark:text-stone-200 transition"
              >
                <span>{t(cfg.labelKey) || cfg.label}</span>
                <span className="text-[10px] font-mono uppercase text-[#b8864d]">
                  .{cfg.defaultFormat}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Filters, Search & Sort */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-black/40 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                t('artifacts.searchPlaceholder') ||
                'Search artifacts by title, content, or chat...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-light-200 dark:border-[#2a231c] bg-light-secondary dark:bg-[#14110e] text-black dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#b8864d]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-light-200 dark:border-[#2a231c] bg-light-secondary dark:bg-[#14110e] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
            >
              <option value="all">
                {t('artifacts.allModesFilter') || 'All Modes'}
              </option>
              {ARTIFACT_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(m.labelKey) || m.label}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-2 text-xs rounded-xl border border-light-200 dark:border-[#2a231c] bg-light-secondary dark:bg-[#14110e] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
            >
              <option value="updated">
                {t('artifacts.sortUpdated') || 'Recently Updated'}
              </option>
              <option value="title">
                {t('artifacts.sortTitle') || 'Title (A-Z)'}
              </option>
              <option value="version">
                {t('artifacts.sortVersion') || 'Highest Version'}
              </option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {filterKinds.map((fk) => (
            <button
              key={fk.id}
              type="button"
              onClick={() => setKindFilter(fk.id)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-medium border transition',
                kindFilter === fk.id
                  ? 'border-[#b8864d] bg-[#b8864d]/15 text-black dark:text-[#f3d5ab]'
                  : 'border-light-200 dark:border-[#2a231c] bg-light-secondary dark:bg-[#14110e] text-black/65 dark:text-stone-400 hover:border-[#b8864d]/40',
              )}
            >
              {fk.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk ZIP Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="p-3 rounded-2xl border border-[#b8864d]/45 bg-[#b8864d]/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-black dark:text-stone-100">
            <Archive className="w-4 h-4 text-[#b8864d]" />
            <span>
              {selectedIds.size}{' '}
              {t('artifacts.selectedCountLabel') || 'selected'}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={bundleFormat}
              onChange={(e) => setBundleFormat(e.target.value as any)}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#120f0d] text-black dark:text-stone-100"
            >
              <option value="native">Native Formats</option>
              <option value="docx">Convert All to .docx</option>
              <option value="xlsx">Convert All to .xlsx</option>
              <option value="pptx">Convert All to .pptx</option>
              <option value="html">Convert All to .html</option>
              <option value="md">Convert All to .md</option>
            </select>
            <button
              type="button"
              disabled={exportingBundle}
              onClick={handleBulkExportZip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 disabled:opacity-40 transition"
            >
              {exportingBundle ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              <span>{t('artifacts.downloadBundleZip') || 'Download ZIP'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2.5 py-1.5 rounded-xl text-xs text-black/70 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5"
            >
              {t('common.cancel') || 'Clear'}
            </button>
          </div>
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-stone-500">
          <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#b8864d]" />
          {t('common.loading') || 'Loading...'}
        </div>
      ) : filteredArtifacts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-light-200 dark:border-[#2e2720] p-12 text-center space-y-3">
          <Files className="w-8 h-8 text-[#b8864d] mx-auto opacity-80" />
          <p className="text-sm font-medium text-black dark:text-stone-200">
            {t('artifacts.hubEmpty') || 'No artifacts found.'}
          </p>
          <p className="text-xs text-black/55 dark:text-stone-400 max-w-md mx-auto">
            {t('artifacts.emptyDescription') ||
              'Ask the chat to create a report, statement, Excel workbook, presentation, or code.'}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 transition"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{t('navigation.newQuery') || 'New Query'}</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredArtifacts.map((art) => {
            const Icon = kindIcon(art.kind);
            const modeCfg = getArtifactModeConfig(art.mode);
            const isChecked = selectedIds.has(art.id);
            return (
              <div
                key={art.id}
                className={cn(
                  'group rounded-2xl border bg-light-secondary/70 dark:bg-[#14110e] transition p-4 flex flex-col justify-between gap-4 shadow-sm',
                  isChecked
                    ? 'border-[#b8864d] ring-1 ring-[#b8864d]/30'
                    : 'border-light-200 dark:border-[#2a231c] hover:border-[#b8864d]/60',
                )}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-[#b8864d]/15 text-[#b8864d] shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-black dark:text-stone-100 truncate">
                          {art.title}
                        </h3>
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-black/55 dark:text-stone-400">
                          <span className="font-mono uppercase px-1.5 py-0.2 rounded bg-[#b8864d]/15 text-[#b8864d] font-semibold">
                            {art.kind}
                          </span>
                          {art.mode && art.mode !== 'general' && (
                            <span className="px-1.5 py-0.2 rounded bg-black/5 dark:bg-white/10 text-black/75 dark:text-stone-300 font-medium">
                              {t(modeCfg.labelKey) || modeCfg.label}
                            </span>
                          )}
                          <span>v{art.currentVersion}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            {new Date(art.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleSelection(art.id)}
                      className="p-1 rounded-lg text-stone-400 hover:text-[#b8864d] shrink-0"
                      title="Select for ZIP export"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-[#b8864d]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {art.chatTitle && (
                    <Link
                      href={`/c/${art.chatId}`}
                      className="inline-flex items-center gap-1 text-[11px] text-[#b8864d] hover:underline truncate max-w-full"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{art.chatTitle}</span>
                    </Link>
                  )}

                  <p className="text-xs text-black/65 dark:text-stone-400 line-clamp-3 font-mono bg-light-primary/60 dark:bg-[#0d0b09] p-2.5 rounded-xl border border-light-200/70 dark:border-[#221c16]">
                    {(art.content || '').slice(0, 220) || '—'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-light-200/70 dark:border-[#221c16] gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openInspector(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t('artifacts.tabPreview') || 'Preview'}</span>
                    </button>
                    <ArtifactExportMenu artifact={art} compact />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(art.id)}
                    title={t('common.delete') || 'Delete'}
                    className="p-1.5 rounded-lg text-black/45 dark:text-stone-500 hover:bg-red-500/10 hover:text-red-500 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inspector Modal */}
      {selectedArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#120f0d] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-light-200 dark:border-[#251f19] flex flex-wrap items-center justify-between gap-3 bg-light-secondary dark:bg-[#161310]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-black dark:text-stone-100 truncate">
                    {selectedArtifact.title}
                  </h2>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#b8864d]/20 text-[#b8864d] font-semibold">
                    {selectedArtifact.kind} v{selectedArtifact.currentVersion}
                  </span>
                </div>
                {selectedArtifact.chatTitle && (
                  <Link
                    href={`/c/${selectedArtifact.chatId}`}
                    className="inline-flex items-center gap-1 text-xs text-[#b8864d] hover:underline mt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{selectedArtifact.chatTitle}</span>
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-light-200/70 dark:bg-[#221c16] p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setModalTab('preview')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium',
                      modalTab === 'preview'
                        ? 'bg-light-primary dark:bg-[#120f0d] text-black dark:text-stone-100 shadow-sm'
                        : 'text-black/60 dark:text-stone-400',
                    )}
                  >
                    {t('artifacts.tabPreview') || 'Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('settings')}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium',
                      modalTab === 'settings'
                        ? 'bg-light-primary dark:bg-[#120f0d] text-black dark:text-stone-100 shadow-sm'
                        : 'text-black/60 dark:text-stone-400',
                    )}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{t('artifacts.tabSettings') || 'Settings'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('history')}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium',
                      modalTab === 'history'
                        ? 'bg-light-primary dark:bg-[#120f0d] text-black dark:text-stone-100 shadow-sm'
                        : 'text-black/60 dark:text-stone-400',
                    )}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>{t('artifacts.tabHistory') || 'History'}</span>
                  </button>
                </div>

                <ArtifactExportMenu artifact={selectedArtifact} />

                <button
                  type="button"
                  onClick={() => setSelectedArtifact(null)}
                  className="p-1.5 rounded-lg text-black/60 dark:text-stone-400 hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loadingDetail ? (
                <div className="flex items-center justify-center py-12 text-xs text-stone-500">
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  {t('common.loading') || 'Loading...'}
                </div>
              ) : modalTab === 'preview' ? (
                <ArtifactPreviewRenderer artifact={selectedArtifact} />
              ) : modalTab === 'settings' ? (
                <ArtifactStyleSettingsForm
                  artifact={selectedArtifact}
                  onSave={handleSaveSettings}
                />
              ) : (
                <div className="space-y-2">
                  {versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="p-3 rounded-xl border border-light-200 dark:border-[#251f19] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#b8864d]">
                            v{ver.versionNumber}
                          </span>
                          <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5 text-stone-500">
                            {ver.author}
                          </span>
                          <span className="text-xs text-stone-500">
                            {new Date(ver.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {ver.summary && (
                          <p className="text-xs text-black/75 dark:text-stone-300 mt-1">
                            {ver.summary}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <ArtifactExportMenu
                          artifact={selectedArtifact}
                          versionId={ver.id}
                          compact
                        />
                        {ver.versionNumber !==
                          selectedArtifact.currentVersion && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRevert(selectedArtifact.id, ver.id)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('artifacts.restore') || 'Restore'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ArtifactsHubPage;
