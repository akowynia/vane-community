'use client';

import React from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileOutput,
  ChevronDown,
  FileText,
  BarChart3,
  FileCheck2,
  Cpu,
  ClipboardList,
  Briefcase,
  ShieldAlert,
  GraduationCap,
  FileSpreadsheet,
  Presentation,
  Code2,
  X,
  Check,
} from 'lucide-react';
import { ArtifactMode, ArtifactTone } from '@/lib/types';
import {
  ARTIFACT_MODES,
  getArtifactModeConfig,
  getKindForFormat,
} from '@/lib/artifacts/modes';
import { useChat } from '@/lib/hooks/useChat';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const MODE_ICONS: Record<ArtifactMode, React.ComponentType<any>> = {
  general: FileText,
  report: BarChart3,
  statement: FileCheck2,
  specification: Cpu,
  protocol: ClipboardList,
  proposal: Briefcase,
  audit: ShieldAlert,
  academic: GraduationCap,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  code: Code2,
};

const FORMAT_CHIPS = [
  { id: 'docx', label: '.docx' },
  { id: 'xlsx', label: '.xlsx' },
  { id: 'pptx', label: '.pptx' },
  { id: 'pdf', label: '.pdf' },
  { id: 'html', label: '.html' },
  { id: 'md', label: '.md' },
  { id: 'csv', label: '.csv' },
  { id: 'json', label: '.json' },
  { id: 'yaml', label: '.yaml' },
  { id: 'code', label: 'Code' },
];

const TONE_OPTIONS: Array<{ id: ArtifactTone; key: string; fallback: string }> =
  [
    { id: 'formal', key: 'artifacts.toneFormal', fallback: 'Formal' },
    { id: 'executive', key: 'artifacts.toneExecutive', fallback: 'Executive' },
    { id: 'technical', key: 'artifacts.toneTechnical', fallback: 'Technical' },
    { id: 'academic', key: 'artifacts.toneAcademic', fallback: 'Academic' },
    { id: 'concise', key: 'artifacts.toneConcise', fallback: 'Concise' },
  ];

interface ArtifactModeSelectorProps {
  position?: 'top' | 'bottom';
  align?: 'left' | 'right';
}

export const ArtifactModeSelector: React.FC<ArtifactModeSelectorProps> = ({
  position = 'bottom',
  align = 'left',
}) => {
  const {
    artifactDraftConfig,
    setArtifactDraftConfig,
    clearArtifactDraftConfig,
  } = useChat();
  const { t } = useTranslation();

  const activeModeCfg = getArtifactModeConfig(artifactDraftConfig.mode);
  const ActiveIcon = MODE_ICONS[artifactDraftConfig.mode] || FileOutput;

  const selectMode = (modeId: ArtifactMode) => {
    const cfg = getArtifactModeConfig(modeId);
    setArtifactDraftConfig((prev) => ({
      ...prev,
      enabled: true,
      mode: modeId,
      kind: cfg.defaultKind,
      targetFormat: cfg.defaultFormat,
      tone: cfg.defaultTone,
    }));
  };

  const selectFormat = (formatId: string) => {
    setArtifactDraftConfig((prev) => ({
      ...prev,
      enabled: true,
      targetFormat: formatId,
      kind: getKindForFormat(formatId, prev.kind),
    }));
  };

  return (
    <Popover className="relative">
      {({ open }) => (
        <>
          <PopoverButton
            type="button"
            title={
              t('artifacts.studioModeTooltip') ||
              'Create Document / File Mode (Reports, Statements, Excel, Slides...)'
            }
            className={cn(
              'p-2 rounded-xl transition duration-200 focus:outline-none flex items-center gap-1',
              artifactDraftConfig.enabled
                ? 'bg-[#b8864d]/20 text-[#b8864d] border border-[#b8864d]/40'
                : 'text-black/50 dark:text-white/50 hover:bg-light-secondary dark:hover:bg-dark-secondary hover:text-black dark:hover:text-white',
            )}
          >
            <ActiveIcon size={16} />
            {artifactDraftConfig.enabled && (
              <span className="hidden sm:inline text-[11px] font-semibold max-w-[90px] truncate">
                {t(activeModeCfg.labelKey) || activeModeCfg.label}
              </span>
            )}
            <ChevronDown
              size={14}
              className={cn(open ? 'rotate-180' : 'rotate-0', 'transition')}
            />
          </PopoverButton>

          <AnimatePresence>
            {open && (
              <PopoverPanel
                static
                className={cn(
                  'absolute z-[70] w-[320px] sm:w-[400px]',
                  align === 'right' ? 'right-0' : 'left-0',
                  position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
                )}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.12 }}
                  className="rounded-2xl border border-light-200 dark:border-[#2e2720] bg-light-primary dark:bg-[#14110e] shadow-2xl p-3 space-y-3 max-h-[70vh] overflow-y-auto"
                >
                  {/* Header Toggle */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-light-200 dark:border-[#251f19]">
                    <div className="flex items-center gap-2">
                      <FileOutput className="w-4 h-4 text-[#b8864d]" />
                      <span className="text-xs font-semibold text-black dark:text-stone-100">
                        {t('artifacts.studioTitle') || 'File & Document Mode'}
                      </span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">
                        {t('common.beta') || 'BETA'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        artifactDraftConfig.enabled
                          ? clearArtifactDraftConfig()
                          : setArtifactDraftConfig((p) => ({
                              ...p,
                              enabled: true,
                            }))
                      }
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition',
                        artifactDraftConfig.enabled
                          ? 'bg-[#b8864d] text-stone-950'
                          : 'bg-light-200 dark:bg-[#221c16] text-black/70 dark:text-stone-300',
                      )}
                    >
                      {artifactDraftConfig.enabled
                        ? t('artifacts.studioActive') || 'Active'
                        : t('artifacts.studioEnable') || 'Enable'}
                    </button>
                  </div>

                  {/* Mode Grid */}
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-black/50 dark:text-stone-400 mb-1.5">
                      {t('artifacts.selectModeLabel') || 'Document Mode'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ARTIFACT_MODES.map((m) => {
                        const Icon = MODE_ICONS[m.id] || FileText;
                        const isSelected =
                          artifactDraftConfig.enabled &&
                          artifactDraftConfig.mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => selectMode(m.id)}
                            className={cn(
                              'flex items-start gap-2 p-2 rounded-xl border text-left transition',
                              isSelected
                                ? 'border-[#b8864d] bg-[#b8864d]/15 text-black dark:text-[#f3d5ab]'
                                : 'border-light-200 dark:border-[#251f19] hover:border-[#b8864d]/50 text-black/80 dark:text-stone-200',
                            )}
                          >
                            <Icon className="w-3.5 h-3.5 text-[#b8864d] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold truncate">
                                {t(m.labelKey) || m.label}
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono uppercase">
                                .{m.defaultFormat}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Output Format Chips */}
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-black/50 dark:text-stone-400 mb-1.5">
                      {t('artifacts.outputFormatLabel') || 'Target File Format'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {FORMAT_CHIPS.map((fmt) => {
                        const isSelected =
                          artifactDraftConfig.enabled &&
                          artifactDraftConfig.targetFormat === fmt.id;
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => selectFormat(fmt.id)}
                            className={cn(
                              'px-2 py-1 rounded-lg text-[10.5px] font-mono font-semibold border transition',
                              isSelected
                                ? 'border-[#b8864d] bg-[#b8864d] text-stone-950'
                                : 'border-light-200 dark:border-[#2a231c] text-black/70 dark:text-stone-300 hover:border-[#b8864d]/50',
                            )}
                          >
                            {fmt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Tone & Clarification Policy */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-light-200 dark:border-[#251f19]">
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-semibold text-black/50 dark:text-stone-400 mb-1">
                        {t('artifacts.toneLabel') || 'Tone'}
                      </label>
                      <select
                        value={artifactDraftConfig.tone}
                        onChange={(e) =>
                          setArtifactDraftConfig((p) => ({
                            ...p,
                            enabled: true,
                            tone: e.target.value as ArtifactTone,
                          }))
                        }
                        className="w-full px-2 py-1 text-[11px] rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-secondary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      >
                        {TONE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {t(opt.key) || opt.fallback}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-semibold text-black/50 dark:text-stone-400 mb-1">
                        {t('artifacts.clarifyPolicyLabel') || 'Clarification'}
                      </label>
                      <select
                        value={artifactDraftConfig.clarificationPolicy}
                        onChange={(e) =>
                          setArtifactDraftConfig((p) => ({
                            ...p,
                            enabled: true,
                            clarificationPolicy: e.target.value as
                              | 'auto'
                              | 'always'
                              | 'never',
                          }))
                        }
                        className="w-full px-2 py-1 text-[11px] rounded-lg border border-light-200 dark:border-[#2e2720] bg-light-secondary dark:bg-[#0d0b09] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      >
                        <option value="auto">
                          {t('artifacts.clarifyAuto') || 'Auto'}
                        </option>
                        <option value="always">
                          {t('artifacts.clarifyAlways') || 'Ask First'}
                        </option>
                        <option value="never">
                          {t('artifacts.clarifyNever') || 'Direct (Skip)'}
                        </option>
                      </select>
                    </div>
                  </div>
                </motion.div>
              </PopoverPanel>
            )}
          </AnimatePresence>
        </>
      )}
    </Popover>
  );
};

export const ActiveArtifactModePill: React.FC = () => {
  const { artifactDraftConfig, clearArtifactDraftConfig } = useChat();
  const { t } = useTranslation();

  if (!artifactDraftConfig.enabled) return null;
  const cfg = getArtifactModeConfig(artifactDraftConfig.mode);
  const Icon = MODE_ICONS[artifactDraftConfig.mode] || FileOutput;

  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl bg-[#b8864d]/15 border border-[#b8864d]/35 text-xs text-black dark:text-[#f3d5ab]">
      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
        <Icon className="w-3.5 h-3.5 text-[#b8864d] shrink-0" />
        <span className="font-semibold truncate">
          {t(cfg.labelKey) || cfg.label}
        </span>
        <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-[#b8864d]/25 text-[#b8864d] font-bold">
          .{artifactDraftConfig.targetFormat}
        </span>
        <span className="text-[10px] opacity-75 hidden sm:inline">
          • {artifactDraftConfig.tone}
        </span>
        <Check className="w-3 h-3 text-emerald-500 hidden sm:inline" />
      </div>
      <button
        type="button"
        onClick={clearArtifactDraftConfig}
        className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
        title={t('common.close') || 'Disable mode'}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export default ArtifactModeSelector;
