'use client';

import React, { useEffect, useState } from 'react';
import { Save, Loader2 } from 'lucide-react';
import {
  ArtifactDocumentTheme,
  ArtifactMode,
  ArtifactSlideTheme,
  ArtifactTone,
  ChatArtifactRecord,
  DocxStyleConfig,
} from '@/lib/types';
import { ARTIFACT_MODES } from '@/lib/artifacts/modes';
import { useTranslation } from '@/lib/i18n';

interface ArtifactStyleSettingsFormProps {
  artifact: ChatArtifactRecord;
  disabled?: boolean;
  onSave: (payload: {
    mode: ArtifactMode;
    docxStyleConfig: DocxStyleConfig;
  }) => Promise<void>;
}

export const ArtifactStyleSettingsForm: React.FC<
  ArtifactStyleSettingsFormProps
> = ({ artifact, disabled = false, onSave }) => {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);

  const [mode, setMode] = useState<ArtifactMode>(artifact.mode || 'general');
  const [theme, setTheme] = useState<ArtifactDocumentTheme>(
    artifact.docxStyleConfig?.theme || 'vane',
  );
  const [tone, setTone] = useState<ArtifactTone>(
    artifact.docxStyleConfig?.tone || 'executive',
  );
  const [pageSize, setPageSize] = useState<'A4' | 'LETTER'>(
    artifact.docxStyleConfig?.pageSize || 'A4',
  );
  const [slideTheme, setSlideTheme] = useState<ArtifactSlideTheme>(
    artifact.docxStyleConfig?.slideTheme || 'warm-gold',
  );
  const [includeCover, setIncludeCover] = useState<boolean>(
    Boolean(artifact.docxStyleConfig?.includeCover),
  );
  const [includeToc, setIncludeToc] = useState<boolean>(
    Boolean(artifact.docxStyleConfig?.includeToc),
  );
  const [includePageNumbers, setIncludePageNumbers] = useState<boolean>(
    artifact.docxStyleConfig?.includePageNumbers ?? true,
  );
  const [includeSources, setIncludeSources] = useState<boolean>(
    artifact.docxStyleConfig?.includeSources ?? true,
  );
  const [includeMetadata, setIncludeMetadata] = useState<boolean>(
    artifact.docxStyleConfig?.includeMetadata ?? true,
  );
  const [author, setAuthor] = useState(artifact.docxStyleConfig?.author || '');
  const [organization, setOrganization] = useState(
    artifact.docxStyleConfig?.organization || '',
  );
  const [documentNumber, setDocumentNumber] = useState(
    artifact.docxStyleConfig?.documentNumber || '',
  );
  const [reportingPeriod, setReportingPeriod] = useState(
    artifact.docxStyleConfig?.reportingPeriod || '',
  );
  const [subtitle, setSubtitle] = useState(
    artifact.docxStyleConfig?.subtitle || '',
  );

  useEffect(() => {
    setMode(artifact.mode || 'general');
    setTheme(artifact.docxStyleConfig?.theme || 'vane');
    setTone(artifact.docxStyleConfig?.tone || 'executive');
    setPageSize(artifact.docxStyleConfig?.pageSize || 'A4');
    setSlideTheme(artifact.docxStyleConfig?.slideTheme || 'warm-gold');
    setIncludeCover(Boolean(artifact.docxStyleConfig?.includeCover));
    setIncludeToc(Boolean(artifact.docxStyleConfig?.includeToc));
    setIncludePageNumbers(artifact.docxStyleConfig?.includePageNumbers ?? true);
    setIncludeSources(artifact.docxStyleConfig?.includeSources ?? true);
    setIncludeMetadata(artifact.docxStyleConfig?.includeMetadata ?? true);
    setAuthor(artifact.docxStyleConfig?.author || '');
    setOrganization(artifact.docxStyleConfig?.organization || '');
    setDocumentNumber(artifact.docxStyleConfig?.documentNumber || '');
    setReportingPeriod(artifact.docxStyleConfig?.reportingPeriod || '');
    setSubtitle(artifact.docxStyleConfig?.subtitle || '');
  }, [artifact]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || saving) return;
    setSaving(true);
    try {
      await onSave({
        mode,
        docxStyleConfig: {
          theme,
          tone,
          pageSize,
          slideTheme,
          includeCover,
          includeToc,
          includePageNumbers,
          includeSources,
          includeMetadata,
          author: author.trim() || undefined,
          organization: organization.trim() || undefined,
          documentNumber: documentNumber.trim() || undefined,
          reportingPeriod: reportingPeriod.trim() || undefined,
          subtitle: subtitle.trim() || undefined,
        },
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.selectModeLabel') || 'Document Mode'}
          </label>
          <select
            value={mode}
            disabled={disabled}
            onChange={(e) => setMode(e.target.value as ArtifactMode)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          >
            {ARTIFACT_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {t(m.labelKey) || m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.themeLabel') || 'Visual Theme'}
          </label>
          <select
            value={theme}
            disabled={disabled}
            onChange={(e) => setTheme(e.target.value as ArtifactDocumentTheme)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          >
            <option value="vane">Vane Warm Gold</option>
            <option value="corporate">Corporate Navy</option>
            <option value="academic">Academic Serif</option>
            <option value="minimal">Minimal Clean</option>
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.pageSizeLabel') || 'Page Size'}
          </label>
          <select
            value={pageSize}
            disabled={disabled}
            onChange={(e) => setPageSize(e.target.value as 'A4' | 'LETTER')}
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          >
            <option value="A4">A4 (210 × 297 mm)</option>
            <option value="LETTER">US Letter</option>
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.slideThemeLabel') || 'Slide Deck Theme'}
          </label>
          <select
            value={slideTheme}
            disabled={disabled}
            onChange={(e) =>
              setSlideTheme(e.target.value as ArtifactSlideTheme)
            }
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          >
            <option value="warm-gold">Warm Gold</option>
            <option value="dark-modern">Dark Modern</option>
            <option value="minimal-light">Minimal Light</option>
            <option value="cyber-tech">Cyber Tech</option>
            <option value="business-emerald">Business Emerald</option>
          </select>
        </div>
      </div>

      {/* Formal Metadata Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-light-200 dark:border-[#251f19]">
        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.authorLabel') || 'Author'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="e.g. Jan Kowalski"
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.organizationLabel') || 'Organization / Unit'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            placeholder="e.g. R&D Department"
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.documentNumberLabel') || 'Document ID / Ref'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={documentNumber}
            onChange={(e) => setDocumentNumber(e.target.value)}
            placeholder="e.g. REP-2026/Q4"
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
            {t('artifacts.reportingPeriodLabel') || 'Reporting Period'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={reportingPeriod}
            onChange={(e) => setReportingPeriod(e.target.value)}
            placeholder="e.g. Q4 2026"
            className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
          />
        </div>
      </div>

      <div>
        <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-black/60 dark:text-stone-400 mb-1">
          {t('artifacts.subtitleLabel') || 'Subtitle'}
        </label>
        <input
          type="text"
          disabled={disabled}
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Optional document subtitle..."
          className="w-full px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
        />
      </div>

      {/* Layout Toggles */}
      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-200 dark:border-[#251f19]">
        {[
          {
            label: t('artifacts.includeCoverLabel') || 'Cover & Metadata Page',
            checked: includeCover,
            onChange: setIncludeCover,
          },
          {
            label: t('artifacts.includeTocLabel') || 'Table of Contents',
            checked: includeToc,
            onChange: setIncludeToc,
          },
          {
            label:
              t('artifacts.includePageNumbersLabel') || 'Header & Page Numbers',
            checked: includePageNumbers,
            onChange: setIncludePageNumbers,
          },
          {
            label: t('artifacts.includeSourcesLabel') || 'Include Sources',
            checked: includeSources,
            onChange: setIncludeSources,
          },
          {
            label:
              t('artifacts.includeMetadataLabel') || 'Include Metadata Line',
            checked: includeMetadata,
            onChange: setIncludeMetadata,
          },
        ].map((item, idx) => (
          <label
            key={idx}
            className="flex items-center gap-2 cursor-pointer text-[11px] text-black/80 dark:text-stone-300"
          >
            <input
              type="checkbox"
              disabled={disabled}
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              className="rounded border-stone-400 text-[#b8864d] focus:ring-[#b8864d]"
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={disabled || saving}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 disabled:opacity-40 transition"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>{t('common.save') || 'Save Settings'}</span>
        </button>
      </div>
    </form>
  );
};

export default ArtifactStyleSettingsForm;
