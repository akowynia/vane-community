'use client';

import React, { useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import {
  Download,
  ChevronDown,
  Printer,
  Loader2,
  FileCheck2,
  FileSpreadsheet,
  Presentation,
  Globe,
  FileText,
  Code2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ChatArtifactRecord } from '@/lib/types';
import {
  getArtifactModeConfig,
  getAvailableExportFormats,
} from '@/lib/artifacts/modes';
import {
  buildNotePrintDocumentHtml,
  executeIframePrint,
} from '@/lib/utils/printExport';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface ArtifactExportMenuProps {
  artifact: ChatArtifactRecord;
  versionId?: string;
  compact?: boolean;
  align?: 'left' | 'right';
}

function getFormatIcon(formatId: string): React.ComponentType<any> {
  switch (formatId) {
    case 'docx':
      return FileCheck2;
    case 'xlsx':
    case 'csv':
    case 'tsv':
      return FileSpreadsheet;
    case 'pptx':
      return Presentation;
    case 'pdf':
      return Printer;
    case 'html':
      return Globe;
    case 'json':
    case 'yaml':
    case 'xml':
    case 'native':
      return Code2;
    default:
      return FileText;
  }
}

export const ArtifactExportMenu: React.FC<ArtifactExportMenuProps> = ({
  artifact,
  versionId,
  compact = false,
  align = 'right',
}) => {
  const { t, locale } = useTranslation();
  const [printing, setPrinting] = useState(false);

  const formats = getAvailableExportFormats(artifact.kind, artifact.language);
  const modeCfg = getArtifactModeConfig(artifact.mode);

  const handlePrintPdf = async (close: () => void) => {
    setPrinting(true);
    try {
      const styleCfg = artifact.docxStyleConfig || {};
      const sourcesList = Array.isArray(artifact.sources)
        ? artifact.sources.map((s: any, idx: number) => ({
            id: idx + 1,
            metadata: {
              title: s?.metadata?.title || s?.title || s?.metadata?.url,
              url: s?.metadata?.url || s?.url,
              snippet: s?.content || s?.snippet,
            },
            pageContent: s?.content || s?.snippet,
          }))
        : [];

      const subtitle = [
        artifact.mode && artifact.mode !== 'general' ? modeCfg.label : null,
        styleCfg.documentNumber,
        styleCfg.reportingPeriod,
        styleCfg.subtitle,
      ]
        .filter(Boolean)
        .join(' • ');

      const html = await buildNotePrintDocumentHtml({
        title: artifact.title,
        content: artifact.content || '',
        sources: sourcesList,
        includeSources: styleCfg.includeSources ?? true,
        locale,
        metaSubtitle: subtitle || undefined,
        pdfStyle: styleCfg.theme || modeCfg.defaultTheme || 'vane',
      });

      const ok = await executeIframePrint(html);
      if (!ok) {
        toast.error(t('common.error') || 'Failed to initiate PDF print');
      }
      close();
    } catch (err) {
      console.error('PDF print error:', err);
      toast.error(t('common.error') || 'Failed to prepare PDF');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Popover className="relative">
      {({ open, close }) => (
        <>
          <PopoverButton
            type="button"
            title={t('artifacts.exportFormats') || 'Export / Download Formats'}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg font-medium border transition focus:outline-none',
              compact
                ? 'px-2 py-1 text-[11px] border-light-200 dark:border-[#2a231c] text-black/80 dark:text-stone-200 hover:border-[#b8864d]/60'
                : 'px-2.5 py-1.5 text-xs bg-[#b8864d] text-stone-950 border-transparent hover:brightness-110 font-semibold',
            )}
          >
            {printing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download
                className={cn('w-3.5 h-3.5', compact && 'text-[#b8864d]')}
              />
            )}
            <span>
              {compact
                ? t('common.export') || 'Export'
                : t('artifacts.downloadAs') || 'Download'}
            </span>
            <ChevronDown
              className={cn('w-3 h-3 transition', open && 'rotate-180')}
            />
          </PopoverButton>

          <PopoverPanel
            anchor={{
              to: align === 'left' ? 'bottom start' : 'bottom end',
              gap: 6,
              padding: 8,
            }}
            className="z-[90] w-56 rounded-xl border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#14110e] shadow-2xl p-1.5 space-y-0.5 focus:outline-none"
          >
            {formats.map((fmt) => {
              const FormatIcon = getFormatIcon(fmt.id);

              if (fmt.isClientPrint) {
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={printing}
                    onClick={() => handlePrintPdf(close)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs text-black/85 dark:text-stone-200 hover:bg-[#b8864d]/15 hover:text-[#b8864d] transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <FormatIcon className="w-3.5 h-3.5 text-[#b8864d] shrink-0" />
                      <span className="truncate">{fmt.label}</span>
                    </span>
                    <span className="text-[10px] font-mono opacity-60 uppercase shrink-0">
                      .{fmt.ext}
                    </span>
                  </button>
                );
              }

              const fmtQuery =
                fmt.id === 'native'
                  ? ''
                  : `format=${encodeURIComponent(fmt.id)}`;
              const verQuery = versionId
                ? `versionId=${encodeURIComponent(versionId)}`
                : '';
              const queryStr = [verQuery, fmtQuery].filter(Boolean).join('&');
              const href = `/api/artifacts/${artifact.id}/download${queryStr ? `?${queryStr}` : ''}`;

              return (
                <a
                  key={fmt.id}
                  href={href}
                  onClick={() => close()}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs text-black/85 dark:text-stone-200 hover:bg-[#b8864d]/15 hover:text-[#b8864d] transition"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FormatIcon className="w-3.5 h-3.5 text-[#b8864d] shrink-0" />
                    <span className="truncate">{fmt.label}</span>
                  </span>
                  <span className="text-[10px] font-mono opacity-60 uppercase shrink-0">
                    .{fmt.ext}
                  </span>
                </a>
              );
            })}
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
};

export default ArtifactExportMenu;
