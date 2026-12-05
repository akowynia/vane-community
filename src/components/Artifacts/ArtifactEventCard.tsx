'use client';

import React from 'react';
import {
  FileText,
  FileSpreadsheet,
  Code2,
  GitBranch,
  Download,
  PanelLeftOpen,
  FileCheck2,
  Presentation,
  Globe,
  Database,
  FileType2,
} from 'lucide-react';
import { ArtifactEventData, ArtifactKind } from '@/lib/types';
import { getArtifactModeConfig } from '@/lib/artifacts/modes';
import { getDefaultExtensionForArtifact } from '@/lib/artifacts/helpers';
import { useTranslation } from '@/lib/i18n';

interface ArtifactEventCardProps {
  event: ArtifactEventData;
  onOpenArtifact: (artifactId: string) => void;
}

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

export const ArtifactEventCard: React.FC<ArtifactEventCardProps> = ({
  event,
  onOpenArtifact,
}) => {
  const { t } = useTranslation();
  const Icon = kindIcon(event.kind);
  const modeCfg =
    event.mode && event.mode !== 'general'
      ? getArtifactModeConfig(event.mode)
      : null;

  const defaultExt = getDefaultExtensionForArtifact(
    event.kind,
    null,
    event.targetFormat,
  );
  const downloadFormatQuery =
    defaultExt && defaultExt !== 'md' ? `?format=${defaultExt}` : '';

  const actionLabel =
    event.action === 'created'
      ? t('artifacts.createdVersion', { version: event.versionNumber }) ||
        `Created v${event.versionNumber}`
      : t('artifacts.updatedVersion', { version: event.versionNumber }) ||
        `Updated to v${event.versionNumber}`;

  return (
    <div className="my-2 p-3 rounded-xl border border-[#b8864d]/35 bg-[#b8864d]/[0.07] dark:bg-[#181410] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="p-2 rounded-lg bg-[#b8864d]/20 text-[#b8864d] shrink-0">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-black dark:text-stone-100 truncate">
              {event.title}
            </span>
            {modeCfg && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-black/80 dark:text-stone-200 font-medium">
                {t(modeCfg.labelKey) || modeCfg.label}
              </span>
            )}
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#b8864d]/20 text-[#b8864d] font-semibold">
              .{defaultExt}
            </span>
            <span className="text-[11px] text-black/60 dark:text-stone-400">
              {actionLabel}
            </span>
            {(event.addedLines !== undefined ||
              event.removedLines !== undefined) && (
              <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{event.addedLines || 0}
                </span>{' '}
                <span className="text-red-500 dark:text-red-400">
                  -{event.removedLines || 0}
                </span>
              </span>
            )}
          </div>
          {event.summary && (
            <p className="text-[11px] text-black/60 dark:text-stone-400 truncate mt-0.5">
              {event.summary}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onOpenArtifact(event.artifactId)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#b8864d] text-stone-950 hover:brightness-110 active:scale-95 transition"
        >
          <PanelLeftOpen className="w-3.5 h-3.5" />
          <span>{t('artifacts.openInPanel') || 'Open'}</span>
        </button>
        <a
          href={`/api/artifacts/${event.artifactId}/download${downloadFormatQuery}`}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#120f0d] text-black/80 dark:text-stone-200 hover:border-[#b8864d]/60 transition"
        >
          <Download className="w-3.5 h-3.5 text-[#b8864d]" />
          <span>.{defaultExt}</span>
        </a>
      </div>
    </div>
  );
};

export default ArtifactEventCard;
