'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Markdown, { MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import {
  Files,
  FileText,
  FileCheck2,
  Code2,
  GitBranch,
  FileSpreadsheet,
  Plus,
  Download,
  Copy,
  Check,
  Trash2,
  History,
  Eye,
  Pencil,
  MessageSquarePlus,
  PanelLeftClose,
  RotateCcw,
  Save,
  Loader2,
  Lock,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ArtifactKind,
  ChatArtifactRecord,
  ChatArtifactVersionRecord,
} from '@/lib/types';
import { useChat } from '@/lib/hooks/useChat';
import { useTranslation } from '@/lib/i18n';
import CodeBlock from '@/components/MessageRenderer/CodeBlock';
import MermaidBlock from '@/components/MessageRenderer/MermaidBlock';
import CalloutBlock from '@/components/MessageRenderer/CalloutBlock';
import { computeLineDiff, getDiffStats } from '@/lib/scratchpad/diff';
import { cn } from '@/lib/utils';

const kindMeta: Record<
  ArtifactKind,
  { label: string; badge: string; icon: React.ComponentType<any> }
> = {
  note: { label: 'Note', badge: 'MD', icon: FileText },
  docx: { label: 'Word Document', badge: 'DOCX', icon: FileCheck2 },
  code: { label: 'Code', badge: 'CODE', icon: Code2 },
  diagram: { label: 'Diagram', badge: 'DIAG', icon: GitBranch },
  table: { label: 'Table', badge: 'CSV', icon: FileSpreadsheet },
};

const safeMarkdownOptions: MarkdownToJSX.Options = {
  renderRule(next, node, renderChildren, state) {
    if (node.type === RuleType.codeInline) {
      return `\`${node.text ?? ''}\``;
    }
    if (node.type === RuleType.codeBlock) {
      if ((node.lang || '').toLowerCase() === 'mermaid') {
        return <MermaidBlock key={state.key} chart={node.text ?? ''} />;
      }
      return (
        <CodeBlock key={state.key} language={node.lang || ''}>
          {node.text ?? ''}
        </CodeBlock>
      );
    }
    return next();
  },
  overrides: {
    blockquote: {
      component: CalloutBlock,
    },
    a: {
      component: ({
        href,
        children,
        ...props
      }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
        const cleanHref = (href || '').trim();
        const isSafe =
          cleanHref.startsWith('http://') ||
          cleanHref.startsWith('https://') ||
          cleanHref.startsWith('#');
        if (!isSafe) {
          return <span>{children}</span>;
        }
        return (
          <a
            href={cleanHref}
            target="_blank"
            rel="noopener noreferrer"
            {...props}
          >
            {children}
          </a>
        );
      },
    },
  },
};

export const ChatArtifactsPanel: React.FC<{ mobileDrawer?: boolean }> = ({
  mobileDrawer = false,
}) => {
  const {
    chatId,
    loading: isAiGenerating,
    artifacts,
    activeArtifactId,
    setActiveArtifactId,
    setTargetArtifactId,
    setArtifactsPanelOpen,
    refreshArtifacts,
  } = useChat();
  const { t } = useTranslation();

  const [viewMode, setViewMode] = useState<'preview' | 'edit' | 'history'>(
    'preview',
  );
  const [versions, setVersions] = useState<ChatArtifactVersionRecord[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [selectedDiffVersionId, setSelectedDiffVersionId] = useState<
    string | null
  >(null);

  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<ArtifactKind>('note');

  const activeArtifact: ChatArtifactRecord | null = useMemo(() => {
    if (!artifacts.length) return null;
    return (
      artifacts.find((a) => a.id === activeArtifactId) || artifacts[0] || null
    );
  }, [artifacts, activeArtifactId]);

  useEffect(() => {
    if (activeArtifact) {
      setEditTitle(activeArtifact.title);
      setEditContent(activeArtifact.content);
    } else {
      setEditTitle('');
      setEditContent('');
    }
  }, [activeArtifact?.id, activeArtifact?.currentVersion, activeArtifact?.content, activeArtifact?.title]);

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
  }, [viewMode, activeArtifact?.id, activeArtifact?.currentVersion, loadVersions]);

  const handleCreateArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatId || !newTitle.trim()) return;
    try {
      const res = await fetch(`/api/chats/${chatId}/artifacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          kind: newKind,
          content: `# ${newTitle.trim()}\n\n`,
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

  const renderPreview = () => {
    if (!activeArtifact) return null;
    const content = activeArtifact.content || '';
    const lang = (activeArtifact.language || '').toLowerCase();

    if (activeArtifact.kind === 'diagram') {
      if (lang === 'svg' || content.trim().startsWith('<svg')) {
        return (
          <iframe
            title={activeArtifact.title}
            sandbox="allow-scripts"
            srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:transparent;">${content}</body></html>`}
            className="w-full h-80 rounded-xl border border-light-200 dark:border-[#2a241d] bg-white"
          />
        );
      }
      return <MermaidBlock chart={content} />;
    }

    if (activeArtifact.kind === 'code') {
      if (lang === 'html') {
        return (
          <div className="space-y-2">
            <iframe
              title={activeArtifact.title}
              sandbox="allow-scripts"
              srcDoc={content}
              className="w-full h-72 rounded-xl border border-light-200 dark:border-[#2a241d] bg-white"
            />
            <CodeBlock language="html">{content}</CodeBlock>
          </div>
        );
      }
      return <CodeBlock language={lang || 'text'}>{content}</CodeBlock>;
    }

    return (
      <div className="space-y-3">
        {activeArtifact.kind === 'docx' && (
          <div className="p-2.5 rounded-xl bg-[#b8864d]/10 border border-[#b8864d]/30 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileCheck2 className="w-4 h-4 text-[#b8864d] shrink-0" />
              <div className="text-[11px] min-w-0">
                <p className="font-semibold text-black dark:text-stone-100 truncate">
                  {t('artifacts.docxPreviewBanner') || 'Word Document (.docx)'}
                </p>
                <p className="text-black/60 dark:text-stone-400">
                  {activeArtifact.docxStyleConfig?.pageSize || 'A4'} • v
                  {activeArtifact.currentVersion}
                </p>
              </div>
            </div>
            <a
              href={`/api/artifacts/${activeArtifact.id}/download?format=docx`}
              className="px-2.5 py-1 rounded-lg bg-[#b8864d] text-stone-950 text-[11px] font-semibold hover:brightness-110 transition shrink-0 inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>.docx</span>
            </a>
          </div>
        )}
        <div className="prose prose-sm dark:prose-invert max-w-none break-words text-black dark:text-stone-100 prose-headings:font-semibold prose-p:leading-relaxed prose-table:text-xs">
          <Markdown options={safeMarkdownOptions}>{content}</Markdown>
        </div>
      </div>
    );
  };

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
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[#b8864d]/20 text-[#b8864d] font-semibold">
            {artifacts.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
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
          <div className="flex items-center gap-2">
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as ArtifactKind)}
              className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
            >
              <option value="note">Markdown Note</option>
              <option value="docx">Word (.docx)</option>
              <option value="code">Code</option>
              <option value="diagram">Diagram</option>
              <option value="table">Table (CSV)</option>
            </select>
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
      {artifacts.length === 0 ? (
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
                'Ask the chat to save a note, generate a .docx file, or create code/diagrams — or click + above.'}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Artifact Tabs */}
          <div className="px-2.5 py-2 border-b border-light-200 dark:border-[#251f19] flex items-center gap-1.5 overflow-x-auto shrink-0 [scrollbar-width:none]">
            {artifacts.map((art) => {
              const meta = kindMeta[art.kind] || kindMeta.note;
              const Icon = meta.icon;
              const isActive = activeArtifact?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setActiveArtifactId(art.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border shrink-0 max-w-[170px] transition',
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
            <div className="px-3 py-2 border-b border-light-200 dark:border-[#251f19] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-light-primary/30 dark:bg-[#14110e]">
              <div className="flex items-center gap-1 bg-light-200/60 dark:bg-[#1d1814] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition',
                    viewMode === 'preview'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400',
                  )}
                >
                  <Eye className="w-3 h-3" />
                  <span>{t('artifacts.tabPreview') || 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition',
                    viewMode === 'edit'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400',
                  )}
                >
                  <Pencil className="w-3 h-3" />
                  <span>{t('common.edit') || 'Edit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('history')}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition',
                    viewMode === 'history'
                      ? 'bg-light-primary dark:bg-[#2a231c] text-black dark:text-stone-100 shadow-sm'
                      : 'text-black/60 dark:text-stone-400',
                  )}
                >
                  <History className="w-3 h-3" />
                  <span>{t('artifacts.tabHistory') || 'History'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1">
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
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 disabled:opacity-40 transition"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {t('artifacts.askChat') || 'Edit in Chat'}
                  </span>
                </button>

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

                <a
                  href={`/api/artifacts/${activeArtifact.id}/download${activeArtifact.kind === 'docx' ? '?format=docx' : ''}`}
                  title={t('common.export') || 'Download'}
                  className="p-1.5 rounded-lg text-black/65 dark:text-stone-300 hover:bg-light-200 dark:hover:bg-[#221c16] hover:text-[#b8864d] transition"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>

                {(activeArtifact.kind === 'note' ||
                  activeArtifact.kind === 'table') && (
                  <a
                    href={`/api/artifacts/${activeArtifact.id}/download?format=docx`}
                    title={t('artifacts.exportDocx') || 'Download as .docx'}
                    className="px-1.5 py-1 rounded-lg text-[10px] font-mono font-semibold text-[#b8864d] hover:bg-[#b8864d]/15 transition"
                  >
                    .docx
                  </a>
                )}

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
          )}

          {/* AI Lock Banner */}
          {isAiGenerating && (
            <div className="px-3 py-1.5 bg-[#b8864d]/15 border-b border-[#b8864d]/25 flex items-center gap-2 text-[11px] text-[#b8864d] font-medium shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                {t('artifacts.aiUpdatingLock') ||
                  'AI is processing — editing locked'}
              </span>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3.5 min-h-0">
            {viewMode === 'preview' && renderPreview()}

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
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={`/api/artifacts/${activeArtifact.id}/download?versionId=${ver.id}${activeArtifact.kind === 'docx' ? '&format=docx' : ''}`}
                                onClick={(e) => e.stopPropagation()}
                                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-stone-500 hover:text-[#b8864d]"
                                title={t('common.export') || 'Download'}
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                              {ver.versionNumber !== activeArtifact.currentVersion && (
                                <button
                                  type="button"
                                  disabled={isAiGenerating}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRevertVersion(ver.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-[#b8864d]/15 text-[#b8864d] hover:bg-[#b8864d]/25 disabled:opacity-40"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{t('artifacts.restore') || 'Restore'}</span>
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
