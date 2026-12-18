'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { useChat } from '@/lib/hooks/useChat';
import { useTranslation } from '@/lib/i18n';
import { FlashcardScope, FlashcardSetData, FlashcardStyle } from '@/lib/types';

interface FlashcardInlineEditorProps {
  anchorMessageId: string;
  isLastMessage: boolean;
  existingFlashcards?: FlashcardSetData;
  onClose: () => void;
  onGenerated: (flashcards: FlashcardSetData, targetMessageId: string) => void;
}

const CARD_COUNTS = [5, 10, 15, 20] as const;

const FlashcardInlineEditor: React.FC<FlashcardInlineEditorProps> = ({
  anchorMessageId,
  isLastMessage,
  existingFlashcards,
  onClose,
  onGenerated,
}) => {
  const { chatId, chatModelProvider, sections } = useChat();
  const { t, locale } = useTranslation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const clarifyAbortRef = useRef<AbortController | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);

  const [scope, setScope] = useState<FlashcardScope>(
    existingFlashcards?.scope ||
      (isLastMessage ? (sections.length > 1 ? 'all' : 'last') : 'single'),
  );
  const [style, setStyle] = useState<FlashcardStyle>(
    existingFlashcards?.style || 'basic',
  );
  const [cardCount, setCardCount] = useState<number>(
    existingFlashcards?.cards?.length || 10,
  );
  const [language, setLanguage] = useState<string>(
    existingFlashcards?.language || 'auto',
  );
  const [deckName, setDeckName] = useState<string>(
    existingFlashcards?.deckName || '',
  );
  const [customInstructions, setCustomInstructions] = useState<string>(
    existingFlashcards?.customInstructions || '',
  );

  const [clarifying, setClarifying] = useState<boolean>(false);
  const [clarifyQuestion, setClarifyQuestion] = useState<string>('');
  const [suggestedTopics, setSuggestedTopics] = useState<string[]>(
    existingFlashcards?.focusAreas || [],
  );
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    existingFlashcards?.focusAreas || [],
  );
  const [customTopicInput, setCustomTopicInput] = useState<string>('');
  const [clarifyFailed, setClarifyFailed] = useState<boolean>(false);
  const [generating, setGenerating] = useState<boolean>(false);

  const runClarification = async (requestedScope: FlashcardScope) => {
    if (!chatId || !chatModelProvider?.providerId || !chatModelProvider?.key) {
      return;
    }

    if (clarifyAbortRef.current) {
      clarifyAbortRef.current.abort();
    }
    const controller = new AbortController();
    clarifyAbortRef.current = controller;

    setClarifying(true);
    setClarifyFailed(false);

    try {
      const res = await fetch(`/api/chats/${chatId}/flashcards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'clarify',
          scope: requestedScope,
          targetMessageId: anchorMessageId,
          language: language === 'auto' ? locale : language,
          chatModel: {
            providerId: chatModelProvider.providerId,
            key: chatModelProvider.key,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data.question) {
        setClarifyQuestion(data.question);
      }
      if (
        Array.isArray(data.suggestedTopics) &&
        data.suggestedTopics.length > 0
      ) {
        setSuggestedTopics(data.suggestedTopics);
      }
      if (!deckName && data.suggestedDeckName) {
        setDeckName(data.suggestedDeckName);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setClarifyFailed(true);
      }
    } finally {
      if (clarifyAbortRef.current === controller) {
        setClarifying(false);
      }
    }
  };

  useEffect(() => {
    containerRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
    runClarification(scope);

    return () => {
      clarifyAbortRef.current?.abort();
      generateAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, anchorMessageId]);

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic)
        ? prev.filter((item) => item !== topic)
        : [...prev, topic],
    );
  };

  const handleAddCustomTopic = () => {
    const cleaned = customTopicInput.trim();
    if (!cleaned) return;
    if (!suggestedTopics.includes(cleaned)) {
      setSuggestedTopics((prev) => [...prev, cleaned]);
    }
    if (!selectedTopics.includes(cleaned)) {
      setSelectedTopics((prev) => [...prev, cleaned]);
    }
    setCustomTopicInput('');
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (generating || !chatId) return;

    if (!chatModelProvider?.providerId || !chatModelProvider?.key) {
      toast.error(
        t('chat.noChatModelsConfigured') || 'No chat model configured.',
      );
      return;
    }

    if (generateAbortRef.current) {
      generateAbortRef.current.abort();
    }
    const controller = new AbortController();
    generateAbortRef.current = controller;
    setGenerating(true);

    try {
      const res = await fetch(`/api/chats/${chatId}/flashcards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'generate',
          scope,
          targetMessageId: anchorMessageId,
          focusAreas: selectedTopics,
          customInstructions: customInstructions.trim(),
          cardCount,
          style,
          deckName: deckName.trim() || undefined,
          language,
          chatModel: {
            providerId: chatModelProvider.providerId,
            key: chatModelProvider.key,
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.message ||
            t('flashcards.generateError') ||
            'Failed to generate flashcards.',
        );
      }

      if (data?.flashcards) {
        onGenerated(data.flashcards, data.targetMessageId);
        toast.success(
          t('flashcards.generateSuccess', {
            count: data.flashcards.cards?.length || 0,
          }) || `Generated ${data.flashcards.cards?.length || 0} flashcards.`,
        );
        onClose();
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        toast.error(
          err?.message ||
            t('flashcards.generateError') ||
            'Failed to generate flashcards.',
        );
      }
    } finally {
      if (generateAbortRef.current === controller) {
        setGenerating(false);
      }
    }
  };

  const styleOptions: Array<{
    value: FlashcardStyle;
    label: string;
    desc: string;
  }> = [
    {
      value: 'basic',
      label: t('flashcards.styleBasic') || 'Basic (Q & A)',
      desc: t('flashcards.styleBasicDesc') || 'Direct question and answer',
    },
    {
      value: 'cloze',
      label: t('flashcards.styleCloze') || 'Cloze (Anki)',
      desc: t('flashcards.styleClozeDesc') || 'Fill-in-the-blank {{c1::...}}',
    },
    {
      value: 'definitions',
      label: t('flashcards.styleDefinitions') || 'Definitions',
      desc: t('flashcards.styleDefinitionsDesc') || 'Key terms & explanations',
    },
    {
      value: 'mixed',
      label: t('flashcards.styleMixed') || 'Mixed',
      desc: t('flashcards.styleMixedDesc') || 'Combination of formats',
    },
  ];

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.18 }}
      className="my-4 rounded-2xl border border-[#b8864d]/35 bg-light-secondary/80 dark:bg-[#161310]/95 shadow-lg p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-light-200/70 dark:border-[#2a231b] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[#b8864d]/15 text-[#b8864d] shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-black dark:text-stone-100 truncate">
              {t('flashcards.editorTitle') || 'Create Study Flashcards'}
            </h4>
            <p className="text-[11px] text-black/55 dark:text-stone-400 truncate">
              {t('flashcards.editorSubtitle') ||
                'Choose focus areas and format, then export directly to CSV for Anki.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={generating}
          title={t('common.close') || 'Close'}
          className="p-1.5 rounded-lg text-black/50 dark:text-stone-400 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* AI Clarification & Focus Areas */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#b8864d]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {t('flashcards.focusSectionTitle') ||
                'What should the flashcards focus on?'}
            </span>
          </div>
          <button
            type="button"
            disabled={clarifying || generating}
            onClick={() => runClarification(scope)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-black/55 dark:text-stone-400 hover:text-[#b8864d] transition disabled:opacity-40"
          >
            <RefreshCw
              className={`w-3 h-3 ${clarifying ? 'animate-spin' : ''}`}
            />
            <span>
              {t('flashcards.refreshSuggestions') || 'Refresh suggestions'}
            </span>
          </button>
        </div>

        {clarifying ? (
          <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-light-primary/70 dark:bg-[#1e1915] border border-light-200 dark:border-[#2a231b] text-xs text-black/65 dark:text-stone-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#b8864d] shrink-0" />
            <span>
              {t('flashcards.analyzingContext') ||
                'Analyzing conversation to suggest key focus areas...'}
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {clarifyQuestion && (
              <p className="text-xs font-medium text-black/85 dark:text-stone-200 leading-relaxed">
                {clarifyQuestion}
              </p>
            )}

            {clarifyFailed && suggestedTopics.length === 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                {t('flashcards.clarifyFallbackNotice') ||
                  'Could not auto-detect topics, but you can enter your own focus instructions below.'}
              </p>
            )}

            {suggestedTopics.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestedTopics.map((topic) => {
                  const isSelected = selectedTopics.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      disabled={generating}
                      onClick={() => toggleTopic(topic)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition ${
                        isSelected
                          ? 'bg-[#b8864d]/20 border-[#b8864d] text-black dark:text-white font-medium shadow-xs'
                          : 'bg-light-primary/80 dark:bg-[#1d1814] border-light-200 dark:border-[#2c251d] text-black/70 dark:text-stone-300 hover:border-[#b8864d]/50'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                          isSelected
                            ? 'bg-[#b8864d] border-[#b8864d] text-stone-950'
                            : 'border-stone-400 dark:border-stone-600'
                        }`}
                      >
                        {isSelected && (
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        )}
                      </span>
                      <span>{topic}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Add custom topic chip */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                disabled={generating}
                value={customTopicInput}
                onChange={(e) => setCustomTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTopic();
                  }
                }}
                placeholder={
                  t('flashcards.addTopicPlaceholder') ||
                  'Add a custom focus topic (press Enter)...'
                }
                className="flex-1 px-3 py-1.5 rounded-xl text-xs bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#2b241d] text-black dark:text-stone-100 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d]"
              />
              <button
                type="button"
                disabled={generating || !customTopicInput.trim()}
                onClick={handleAddCustomTopic}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-light-200 dark:bg-[#241e18] text-black/80 dark:text-stone-200 hover:bg-[#b8864d]/20 disabled:opacity-40 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.add') || 'Add'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Custom instructions textarea */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
          {t('flashcards.customInstructionsLabel') ||
            'Additional Focus & Constraints (optional)'}
        </label>
        <textarea
          rows={2}
          disabled={generating}
          value={customInstructions}
          onChange={(e) => setCustomInstructions(e.target.value)}
          placeholder={
            t('flashcards.customInstructionsPlaceholder') ||
            'e.g. Emphasize key dates, legal definitions, exam-level edge cases, or short concise answers...'
          }
          className="w-full px-3 py-2 rounded-xl text-xs bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#2b241d] text-black dark:text-stone-100 placeholder:text-black/40 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#b8864d] resize-none"
        />
      </div>

      {/* Options Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        {/* Card Style */}
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
            <SlidersHorizontal className="w-3 h-3" />
            {t('flashcards.styleLabel') || 'Card Style'}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {styleOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={generating}
                onClick={() => setStyle(opt.value)}
                title={opt.desc}
                className={`px-2.5 py-2 rounded-xl text-left border transition ${
                  style === opt.value
                    ? 'bg-[#b8864d]/20 border-[#b8864d] text-black dark:text-white'
                    : 'bg-light-primary/70 dark:bg-[#1a1612] border-light-200 dark:border-[#2b241d] text-black/75 dark:text-stone-300 hover:border-[#b8864d]/40'
                }`}
              >
                <div className="text-xs font-semibold truncate">
                  {opt.label}
                </div>
                <div className="text-[10px] text-black/50 dark:text-stone-400 truncate">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Scope, Count, Deck Name, Language */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
                {t('flashcards.cardCountLabel') || 'Card Count'}
              </label>
              <div className="flex items-center gap-1">
                {CARD_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={generating}
                    onClick={() => setCardCount(cnt)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      cardCount === cnt
                        ? 'bg-[#b8864d] border-[#b8864d] text-stone-950'
                        : 'bg-light-primary dark:bg-[#1a1612] border-light-200 dark:border-[#2b241d] text-black/70 dark:text-stone-300 hover:border-[#b8864d]/50'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
                {t('flashcards.scopeLabel') || 'Source Scope'}
              </label>
              <select
                disabled={generating}
                value={scope}
                onChange={(e) => {
                  const next = e.target.value as FlashcardScope;
                  setScope(next);
                  runClarification(next);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#2b241d] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
              >
                <option value="all">
                  {t('flashcards.scopeAll') || 'Entire conversation'}
                </option>
                <option value="last">
                  {t('flashcards.scopeLast') || 'Last response only'}
                </option>
                {!isLastMessage && (
                  <option value="single">
                    {t('flashcards.scopeSingle') || 'Selected message only'}
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
                {t('flashcards.deckNameLabel') || 'Deck Name'}
              </label>
              <input
                type="text"
                disabled={generating}
                maxLength={80}
                value={deckName}
                onChange={(e) => setDeckName(e.target.value)}
                placeholder={
                  t('flashcards.deckNamePlaceholder') || 'e.g. Study Deck'
                }
                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#2b241d] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-black/55 dark:text-stone-400">
                {t('flashcards.languageLabel') || 'Language'}
              </label>
              <select
                disabled={generating}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-primary dark:bg-[#120f0d] border border-light-200 dark:border-[#2b241d] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
              >
                <option value="auto">
                  {t('flashcards.languageAuto') || 'Auto (match chat)'}
                </option>
                <option value="Polish">Polski</option>
                <option value="English">English</option>
                <option value="German">Deutsch</option>
                <option value="Spanish">Español</option>
                <option value="French">Français</option>
                <option value="Italian">Italiano</option>
                <option value="Portuguese">Português</option>
                <option value="Ukrainian">Українська</option>
                <option value="Russian">Русский</option>
                <option value="Chinese">中文</option>
                <option value="Japanese">日本語</option>
                <option value="Korean">한국어</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-200/70 dark:border-[#2a231b]">
        <span className="text-[11px] text-black/50 dark:text-stone-400">
          {t('flashcards.selectedFocusCount', {
            count: selectedTopics.length,
          }) || `${selectedTopics.length} focus topic(s) selected`}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-xs font-medium text-black/70 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5 transition"
          >
            {t('common.cancel') || 'Cancel'}
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#b8864d] to-[#d4a373] text-[#0c0a09] hover:brightness-110 active:scale-95 disabled:opacity-50 transition shadow-md"
          >
            {generating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {t('flashcards.generatingBtn') || 'Generating flashcards...'}
                </span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {t('flashcards.generateBtn') || 'Generate Flashcards'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default FlashcardInlineEditor;
