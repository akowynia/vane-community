'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Markdown, { MarkdownToJSX, RuleType } from 'markdown-to-jsx';
import {
  Files,
  FileText,
  FileCheck2,
  Code2,
  GitBranch,
  FileSpreadsheet,
  Search,
  Download,
  Trash2,
  ExternalLink,
  Eye,
  X,
  History,
  RotateCcw,
  Loader2,
  Clock,
  MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ArtifactKind,
  ChatArtifactRecord,
  ChatArtifactVersionRecord,
} from '@/lib/types';
import { useTranslation } from '@/lib/i18n';
import CodeBlock from '@/components/MessageRenderer/CodeBlock';
import MermaidBlock from '@/components/MessageRenderer/MermaidBlock';
import CalloutBlock from '@/components/MessageRenderer/CalloutBlock';
import { cn } from '@/lib/utils';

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
      return FileSpreadsheet;
    case 'note':
    default:
      return FileText;
  }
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
        if (!isSafe) return <span>{children}</span>;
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

const ArtifactsHubPage = () => {
  const { t } = useTranslation();
  const [artifacts, setArtifacts] = useState<ArtifactWithChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');

  const [selectedArtifact, setSelectedArtifact] =
    useState<ArtifactWithChat | null>(null);
  const [versions, setVersions] = useState<ChatArtifactVersionRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [modalTab, setModalTab] = useState<'preview' | 'history'>('preview');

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
    fetchArtifacts();
  }, [fetchArtifacts]);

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

  const filteredArtifacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return artifacts.filter((art) => {
      if (kindFilter !== 'all' && art.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        (art.chatTitle && art.chatTitle.toLowerCase().includes(q)) ||
        (art.content || '').toLowerCase().includes(q)
      );
    });
  }, [artifacts, kindFilter, searchQuery]);

  const filterKinds: Array<{ id: string; label: string }> = [
    { id: 'all', label: t('common.all') || 'All' },
    { id: 'note', label: t('artifacts.kindNote') || 'Notes' },
    { id: 'docx', label: 'DOCX' },
    { id: 'code', label: t('artifacts.kindCode') || 'Code' },
    { id: 'diagram', label: t('artifacts.kindDiagram') || 'Diagrams' },
    { id: 'table', label: t('artifacts.kindTable') || 'Tables' },
  ];

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-200 dark:border-[#251f19] pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/30">
            <Files className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-black dark:text-stone-100">
              {t('artifacts.hubTitle') || 'All Artifacts'}
            </h1>
            <p className="text-xs text-black/60 dark:text-stone-400 mt-0.5">
              {t('artifacts.hubSubtitle') ||
                'Browse, preview, download, and manage files, notes, and .docx documents generated across your chats.'}
            </p>
          </div>
        </div>

        <div className="text-xs font-mono px-3 py-1.5 rounded-xl bg-light-secondary dark:bg-[#161310] border border-light-200 dark:border-[#2a231c] text-black/70 dark:text-stone-300 self-start sm:self-auto">
          {filteredArtifacts.length} / {artifacts.length}
        </div>
      </div>

      {/* Filters & Search */}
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
              'Ask the chat to save a note, generate a .docx file, or create code/diagrams.'}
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
            return (
              <div
                key={art.id}
                className="group rounded-2xl border border-light-200 dark:border-[#2a231c] bg-light-secondary/70 dark:bg-[#14110e] hover:border-[#b8864d]/60 transition p-4 flex flex-col justify-between gap-4 shadow-sm"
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
                        <div className="flex items-center gap-1.5 text-[10px] text-black/55 dark:text-stone-400">
                          <span className="font-mono uppercase px-1.5 py-0.2 rounded bg-[#b8864d]/15 text-[#b8864d] font-semibold">
                            {art.kind}
                          </span>
                          <span>v{art.currentVersion}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            {new Date(art.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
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
                    <a
                      href={`/api/artifacts/${art.id}/download${art.kind === 'docx' ? '?format=docx' : ''}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-light-200 dark:border-[#2a231c] hover:border-[#b8864d]/50 text-black/80 dark:text-stone-200 transition"
                    >
                      <Download className="w-3.5 h-3.5 text-[#b8864d]" />
                      <span>{art.kind === 'docx' ? '.docx' : t('common.export') || 'Download'}</span>
                    </a>
                    {art.kind === 'note' && (
                      <a
                        href={`/api/artifacts/${art.id}/download?format=docx`}
                        title={t('artifacts.exportDocx') || 'Download as .docx'}
                        className="px-2 py-1.5 rounded-lg text-[10px] font-mono font-semibold border border-light-200 dark:border-[#2a231c] text-[#b8864d] hover:border-[#b8864d]/50 transition"
                      >
                        .docx
                      </a>
                    )}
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
            <div className="px-5 py-3.5 border-b border-light-200 dark:border-[#251f19] flex items-center justify-between gap-3 bg-light-secondary dark:bg-[#161310]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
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

                <a
                  href={`/api/artifacts/${selectedArtifact.id}/download${selectedArtifact.kind === 'docx' ? '?format=docx' : ''}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('common.export') || 'Download'}</span>
                </a>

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
                selectedArtifact.kind === 'code' ? (
                  <CodeBlock language={selectedArtifact.language || 'text'}>
                    {selectedArtifact.content}
                  </CodeBlock>
                ) : selectedArtifact.kind === 'diagram' ? (
                  selectedArtifact.language === 'svg' ||
                  selectedArtifact.content.trim().startsWith('<svg') ? (
                    <iframe
                      title={selectedArtifact.title}
                      sandbox="allow-scripts"
                      srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;">${selectedArtifact.content}</body></html>`}
                      className="w-full h-96 rounded-xl border border-light-200 dark:border-[#2a241d] bg-white"
                    />
                  ) : (
                    <MermaidBlock chart={selectedArtifact.content} />
                  )
                ) : (
                  <div className="prose prose-sm dark:prose-invert max-w-none break-words text-black dark:text-stone-100">
                    <Markdown options={safeMarkdownOptions}>
                      {selectedArtifact.content}
                    </Markdown>
                  </div>
                )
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
                        <a
                          href={`/api/artifacts/${selectedArtifact.id}/download?versionId=${ver.id}${selectedArtifact.kind === 'docx' ? '&format=docx' : ''}`}
                          className="p-1.5 rounded-lg border border-light-200 dark:border-[#2a231c] text-stone-500 hover:text-[#b8864d]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        {ver.versionNumber !== selectedArtifact.currentVersion && (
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
