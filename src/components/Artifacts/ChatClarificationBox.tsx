'use client';

import React, { useState } from 'react';
import {
  HelpCircle,
  Check,
  ArrowRight,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { ChatClarificationData } from '@/lib/types';
import { useTranslation } from '@/lib/i18n';

interface ChatClarificationBoxProps {
  clarification: ChatClarificationData;
  disabled?: boolean;
  onConfirm: (selectedOption?: string, customText?: string) => void;
  onSkip: () => void;
}

export const ChatClarificationBox: React.FC<ChatClarificationBoxProps> = ({
  clarification,
  disabled = false,
  onConfirm,
  onSkip,
}) => {
  const { t } = useTranslation();
  const options = Array.isArray(clarification?.options)
    ? clarification.options
    : [];
  const [selectedOption, setSelectedOption] = useState<string>(
    clarification?.selectedOption || (options.length > 0 ? options[0] : ''),
  );
  const [customText, setCustomText] = useState<string>(
    clarification?.customText || '',
  );

  const isResolved =
    clarification.status === 'answered' || clarification.status === 'skipped';

  if (isResolved) {
    let resolvedSummary = '';
    if (clarification.status === 'skipped') {
      resolvedSummary =
        t('artifacts.clarificationSkippedSummary') ||
        'Skipped (proceeded with defaults)';
    } else if (clarification.selectedOption) {
      resolvedSummary = clarification.selectedOption;
      if (clarification.customText) {
        resolvedSummary += ` (${clarification.customText})`;
      }
    } else if (clarification.customText) {
      resolvedSummary = clarification.customText;
    }

    return (
      <div className="w-full px-3.5 py-2.5 rounded-xl bg-[#b8864d]/10 border border-[#b8864d]/25 text-xs text-stone-700 dark:text-stone-300 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-[#b8864d] shrink-0" />
        <span className="font-semibold text-[#b8864d] shrink-0">
          {t('artifacts.clarificationTitle') || 'Clarification'}:
        </span>
        <span className="truncate italic text-stone-800 dark:text-stone-200">
          {resolvedSummary}
        </span>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    if (!selectedOption && !customText.trim()) return;
    onConfirm(selectedOption || undefined, customText.trim() || undefined);
  };

  return (
    <div className="w-full p-4 rounded-2xl bg-[#b8864d]/10 dark:bg-[#b8864d]/[0.07] border border-[#b8864d]/30 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#b8864d]/20 text-[#b8864d]">
            <HelpCircle className="w-4 h-4" />
          </div>
          <h4 className="text-xs font-bold text-stone-900 dark:text-stone-100">
            {t('artifacts.clarificationTitle') || 'Clarify Artifact Details'}
          </h4>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#b8864d]/20 text-[#b8864d] font-semibold">
          <Sparkles className="w-3 h-3" />
          {t('artifacts.clarificationBadge') || 'Artifact Copilot'}
        </span>
      </div>

      <p className="text-sm text-stone-800 dark:text-stone-200 font-medium leading-relaxed">
        {clarification.question}
      </p>

      <div className="space-y-1.5">
        {options.map((option, idx) => {
          const isSelected = selectedOption === option;
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => setSelectedOption(option)}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs border transition flex items-start gap-2.5 ${
                isSelected
                  ? 'border-[#b8864d] bg-[#b8864d]/20 text-stone-950 dark:text-stone-50 font-medium'
                  : 'border-light-200 dark:border-[#2a241d] bg-light-primary/80 dark:bg-[#15110e]/80 text-stone-700 dark:text-stone-300 hover:border-[#b8864d]/50'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full mt-0.5 border flex items-center justify-center shrink-0 transition ${
                  isSelected
                    ? 'border-[#b8864d] bg-[#b8864d] text-stone-950'
                    : 'border-stone-400 dark:border-stone-600'
                }`}
              >
                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
              </span>
              <span className="leading-snug">{option}</span>
            </button>
          );
        })}
      </div>

      <input
        type="text"
        disabled={disabled}
        value={customText}
        onChange={(e) => setCustomText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
        placeholder={
          t('artifacts.clarificationCustomPlaceholder') ||
          'Add custom instructions or specifics...'
        }
        className="w-full px-3 py-2 text-xs rounded-xl border border-light-200 dark:border-[#2a241d] bg-light-primary dark:bg-[#120f0d] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#b8864d] transition"
      />

      <div className="flex items-center justify-between pt-1 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={onSkip}
          className="px-2.5 py-1.5 text-[11px] font-medium text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition inline-flex items-center gap-1"
        >
          <span>
            {t('artifacts.clarificationSkipBtn') || 'Skip (Use Defaults)'}
          </span>
          <ArrowRight className="w-3 h-3" />
        </button>

        <button
          type="button"
          disabled={disabled || (!selectedOption && !customText.trim())}
          onClick={handleSubmit}
          className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[#b8864d] text-stone-950 hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition inline-flex items-center gap-1.5 shadow-sm"
        >
          <Check className="w-3.5 h-3.5" />
          <span>
            {t('artifacts.clarificationConfirmBtn') || 'Confirm & Continue'}
          </span>
        </button>
      </div>
    </div>
  );
};

export default ChatClarificationBox;
