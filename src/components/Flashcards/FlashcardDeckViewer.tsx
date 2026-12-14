'use client';

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  List,
  Plus,
  RotateCw,
  Save,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  X,
  ChevronDown,
} from 'lucide-react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import { FlashcardItem, FlashcardSetData } from '@/lib/types';
import {
  exportFlashcardsFile,
  FlashcardExportFormat,
} from '@/lib/export/exportFlashcards';

interface FlashcardDeckViewerProps {
  chatId: string;
  flashcards: FlashcardSetData;
  onUpdateFlashcards: (updated: FlashcardSetData) => void;
  onDeleteFlashcards: () => void;
  onOpenEditor: () => void;
}

const FlashcardDeckViewer: React.FC<FlashcardDeckViewerProps> = ({
  chatId,
  flashcards,
  onUpdateFlashcards,
  onDeleteFlashcards,
  onOpenEditor,
}) => {
  const { t } = useTranslation();

  const [viewMode, setViewMode] = useState<'study' | 'list'>('study');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState<string>('');
  const [editBack, setEditBack] = useState<string>('');
  const [editTags, setEditTags] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const cards = Array.isArray(flashcards.cards) ? flashcards.cards : [];
  const safeIndex =
    cards.length > 0 ? Math.min(currentIndex, cards.length - 1) : 0;
  const activeCard = cards[safeIndex];

  const persistDeckChanges = async (nextDeck: FlashcardSetData) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/chats/${chatId}/flashcards`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deckName: nextDeck.deckName,
          cards: nextDeck.cards,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || 'Failed to save changes');
      }
      const data = await res.json();
      if (data?.flashcards) {
        onUpdateFlashcards(data.flashcards);
      } else {
        onUpdateFlashcards(nextDeck);
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('flashcards.saveError') ||
          'Failed to save flashcards.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDeck = async () => {
    try {
      const res = await fetch(`/api/chats/${chatId}/flashcards`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Delete failed');
      }
      onDeleteFlashcards();
      toast.success(t('flashcards.deletedSuccess') || 'Flashcards removed.');
    } catch {
      toast.error(
        t('flashcards.deleteError') || 'Failed to remove flashcards.',
      );
    }
  };

  const startEditCard = (card: FlashcardItem) => {
    setEditingCardId(card.id);
    setEditFront(card.front);
    setEditBack(card.back);
    setEditTags((card.tags || []).join(', '));
  };

  const saveEditCard = async (cardId: string) => {
    if (!editFront.trim() || !editBack.trim()) {
      toast.error(
        t('flashcards.emptyCardError') ||
          'Both front and back of the card are required.',
      );
      return;
    }

    const parsedTags = editTags
      .split(',')
      .map((tag) => tag.trim().toLowerCase().replace(/\s+/g, '-'))
      .filter(Boolean)
      .slice(0, 6);

    const updatedCards = cards.map((c) =>
      c.id === cardId
        ? {
            ...c,
            front: editFront.trim(),
            back: editBack.trim(),
            tags: parsedTags,
          }
        : c,
    );

    await persistDeckChanges({
      ...flashcards,
      cards: updatedCards,
    });
    setEditingCardId(null);
  };

  const handleRemoveCard = async (cardId: string) => {
    const updatedCards = cards.filter((c) => c.id !== cardId);
    if (updatedCards.length === 0) {
      await handleDeleteDeck();
      return;
    }
    await persistDeckChanges({
      ...flashcards,
      cards: updatedCards,
    });
    if (safeIndex >= updatedCards.length) {
      setCurrentIndex(Math.max(0, updatedCards.length - 1));
    }
  };

  const handleAddBlankCard = async () => {
    const newId = `custom-${Date.now().toString(36)}`;
    const newCard: FlashcardItem = {
      id: newId,
      front: t('flashcards.newCardFrontDefault') || 'New question',
      back: t('flashcards.newCardBackDefault') || 'Answer',
      tags: [],
    };
    const nextCards = [...cards, newCard];
    await persistDeckChanges({
      ...flashcards,
      cards: nextCards,
    });
    setViewMode('list');
    startEditCard(newCard);
  };

  const handleShuffle = () => {
    if (cards.length <= 1) return;
    const shuffled = [...cards];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    onUpdateFlashcards({ ...flashcards, cards: shuffled });
    setCurrentIndex(0);
    setIsFlipped(false);
  };

  const handleExport = (format: FlashcardExportFormat) => {
    if (cards.length === 0) return;
    exportFlashcardsFile(flashcards, format);
    toast.success(
      t('flashcards.exportSuccess', { format: format.toUpperCase() }) ||
        `Exported flashcards as ${format.toUpperCase()}.`,
    );
  };

  if (cards.length === 0) return null;

  return (
    <div className="mt-5 rounded-2xl border border-light-200 dark:border-[#2c241c] bg-light-secondary/60 dark:bg-[#14110e] shadow-md overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-light-200/80 dark:border-[#261f18] bg-light-primary/60 dark:bg-[#191512]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-[#b8864d]/15 text-[#b8864d] shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-black dark:text-stone-100 truncate max-w-[260px] sm:max-w-sm">
                {flashcards.deckName}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#b8864d]/15 text-[#b8864d] border border-[#b8864d]/25">
                {t('flashcards.cardsCountBadge', { count: cards.length }) ||
                  `${cards.length} cards`}
              </span>
            </div>
            {flashcards.focusAreas && flashcards.focusAreas.length > 0 && (
              <p className="text-[11px] text-black/55 dark:text-stone-400 truncate max-w-md">
                {flashcards.focusAreas.join(' • ')}
              </p>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Toggle */}
          <div className="inline-flex rounded-lg bg-light-200/70 dark:bg-[#221c16] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('study')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                viewMode === 'study'
                  ? 'bg-light-primary dark:bg-[#2e261e] text-black dark:text-white shadow-xs'
                  : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-white'
              }`}
            >
              <RotateCw className="w-3 h-3" />
              <span>{t('flashcards.studyMode') || 'Study'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                viewMode === 'list'
                  ? 'bg-light-primary dark:bg-[#2e261e] text-black dark:text-white shadow-xs'
                  : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-white'
              }`}
            >
              <List className="w-3 h-3" />
              <span>{t('flashcards.listMode') || 'List & Edit'}</span>
            </button>
          </div>

          {/* Primary CSV Export + Dropdown for other formats */}
          <div className="inline-flex items-center rounded-lg bg-[#b8864d] text-stone-950 shadow-sm">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold hover:brightness-105 rounded-l-lg transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('flashcards.downloadCsvBtn') || 'CSV (Anki)'}</span>
            </button>
            <Popover className="relative">
              {({ close }) => (
                <>
                  <PopoverButton
                    type="button"
                    title={t('flashcards.moreFormats') || 'More export formats'}
                    className="px-1.5 py-1.5 border-l border-stone-950/20 hover:brightness-105 rounded-r-lg focus:outline-none"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </PopoverButton>
                  <PopoverPanel className="absolute right-0 mt-1.5 w-48 rounded-xl bg-light-primary dark:bg-[#1b1713] border border-light-200 dark:border-[#2e261e] shadow-xl p-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        handleExport('csv');
                        close();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-left rounded-lg text-xs text-black dark:text-stone-200 hover:bg-light-secondary dark:hover:bg-[#26201a]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#b8864d]" />
                      <div>
                        <div className="font-medium">CSV (.csv)</div>
                        <div className="text-[10px] text-black/50 dark:text-stone-400">
                          {t('flashcards.csvDesc') || 'Anki & Excel'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleExport('tsv');
                        close();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-left rounded-lg text-xs text-black dark:text-stone-200 hover:bg-light-secondary dark:hover:bg-[#26201a]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#b8864d]" />
                      <div>
                        <div className="font-medium">Anki TSV (.txt)</div>
                        <div className="text-[10px] text-black/50 dark:text-stone-400">
                          {t('flashcards.tsvDesc') || 'Tab-separated + deck'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleExport('md');
                        close();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-left rounded-lg text-xs text-black dark:text-stone-200 hover:bg-light-secondary dark:hover:bg-[#26201a]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#b8864d]" />
                      <div>
                        <div className="font-medium">Markdown (.md)</div>
                        <div className="text-[10px] text-black/50 dark:text-stone-400">
                          Obsidian / Notion
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleExport('json');
                        close();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-left rounded-lg text-xs text-black dark:text-stone-200 hover:bg-light-secondary dark:hover:bg-[#26201a]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#b8864d]" />
                      <div>
                        <div className="font-medium">JSON (.json)</div>
                        <div className="text-[10px] text-black/50 dark:text-stone-400">
                          Structured backup
                        </div>
                      </div>
                    </button>
                  </PopoverPanel>
                </>
              )}
            </Popover>
          </div>

          <button
            type="button"
            onClick={onOpenEditor}
            title={
              t('flashcards.regenerateTooltip') || 'Adjust focus & regenerate'
            }
            className="p-1.5 rounded-lg text-black/65 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5 transition"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleDeleteDeck}
            title={t('flashcards.deleteDeckTooltip') || 'Delete flashcards'}
            className="p-1.5 rounded-lg text-black/60 dark:text-stone-400 hover:text-red-500 hover:bg-red-500/10 transition"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      {viewMode === 'study' && activeCard ? (
        <div className="p-4 sm:p-5 space-y-3">
          {/* Interactive Flip Card */}
          <button
            type="button"
            onClick={() => setIsFlipped((prev) => !prev)}
            className="w-full text-left rounded-2xl border border-light-200 dark:border-[#2e261d] bg-light-primary dark:bg-[#1a1612] hover:border-[#b8864d]/60 transition p-5 sm:p-6 min-h-[150px] flex flex-col justify-between shadow-sm"
          >
            <div className="flex items-center justify-between gap-2 w-full mb-3">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                  isFlipped
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[#b8864d]/15 text-[#b8864d]'
                }`}
              >
                {isFlipped
                  ? t('flashcards.cardBackLabel') || 'Answer (Back)'
                  : t('flashcards.cardFrontLabel') || 'Question (Front)'}
              </span>
              <span className="text-[11px] text-black/45 dark:text-stone-400">
                {t('flashcards.clickToFlip') || 'Click card to flip'}
              </span>
            </div>

            <div className="text-sm sm:text-base font-medium text-black dark:text-stone-100 whitespace-pre-wrap leading-relaxed">
              {isFlipped ? activeCard.back : activeCard.front}
            </div>

            {activeCard.tags && activeCard.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-light-200/60 dark:border-[#282119]">
                {activeCard.tags.map((tag, idx) => (
                  <span
                    key={`${tag}-${idx}`}
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-light-secondary dark:bg-[#251f19] text-black/65 dark:text-stone-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </button>

          {/* Navigation Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => {
                  setCurrentIndex((i) => Math.max(0, i - 1));
                  setIsFlipped(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-light-primary dark:bg-[#1e1a15] border border-light-200 dark:border-[#2d251d] text-black/75 dark:text-stone-200 disabled:opacity-40 hover:border-[#b8864d]/50 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{t('common.previous') || 'Previous'}</span>
              </button>
              <button
                type="button"
                disabled={safeIndex >= cards.length - 1}
                onClick={() => {
                  setCurrentIndex((i) => Math.min(cards.length - 1, i + 1));
                  setIsFlipped(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-light-primary dark:bg-[#1e1a15] border border-light-200 dark:border-[#2d251d] text-black/75 dark:text-stone-200 disabled:opacity-40 hover:border-[#b8864d]/50 transition"
              >
                <span>{t('common.next') || 'Next'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="text-xs font-mono text-black/60 dark:text-stone-400">
              {safeIndex + 1} / {cards.length}
            </span>

            <button
              type="button"
              onClick={handleShuffle}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-black/70 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5 transition"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>{t('flashcards.shuffleBtn') || 'Shuffle'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* List & Inline Edit Mode */
        <div className="p-4 space-y-2.5 max-h-[460px] overflow-y-auto">
          {cards.map((card, idx) => {
            const isEditing = editingCardId === card.id;
            return (
              <div
                key={card.id}
                className="p-3 rounded-xl border border-light-200 dark:border-[#2b231b] bg-light-primary/85 dark:bg-[#1a1612] space-y-2"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase text-black/55 dark:text-stone-400">
                        {t('flashcards.cardFrontLabel') || 'Front'}
                      </label>
                      <textarea
                        rows={2}
                        value={editFront}
                        onChange={(e) => setEditFront(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-secondary dark:bg-[#120f0d] border border-light-200 dark:border-[#2e261e] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase text-black/55 dark:text-stone-400">
                        {t('flashcards.cardBackLabel') || 'Back'}
                      </label>
                      <textarea
                        rows={2}
                        value={editBack}
                        onChange={(e) => setEditBack(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-secondary dark:bg-[#120f0d] border border-light-200 dark:border-[#2e261e] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase text-black/55 dark:text-stone-400">
                        {t('flashcards.tagsLabel') || 'Tags (comma-separated)'}
                      </label>
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-light-secondary dark:bg-[#120f0d] border border-light-200 dark:border-[#2e261e] text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setEditingCardId(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-black/70 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <X className="w-3 h-3" />
                        <span>{t('common.cancel') || 'Cancel'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => saveEditCard(card.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-[#b8864d] text-stone-950 hover:brightness-110 disabled:opacity-50"
                      >
                        <Save className="w-3 h-3" />
                        <span>{t('common.save') || 'Save'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-[#b8864d] font-bold">
                          #{idx + 1}
                        </span>
                        <p className="text-xs font-semibold text-black dark:text-stone-100 whitespace-pre-wrap break-words">
                          {card.front}
                        </p>
                      </div>
                      <p className="text-xs text-black/70 dark:text-stone-300 whitespace-pre-wrap break-words pl-5">
                        {card.back}
                      </p>
                      {card.tags && card.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pl-5 pt-1">
                          {card.tags.map((tag, tidx) => (
                            <span
                              key={`${tag}-${tidx}`}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-light-secondary dark:bg-[#251f19] text-black/60 dark:text-stone-400"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditCard(card)}
                        title={t('common.edit') || 'Edit'}
                        className="p-1.5 rounded-lg text-black/55 dark:text-stone-400 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCard(card.id)}
                        title={t('common.delete') || 'Delete'}
                        className="p-1.5 rounded-lg text-black/55 dark:text-stone-400 hover:text-red-500 hover:bg-red-500/10 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            disabled={saving}
            onClick={handleAddBlankCard}
            className="w-full py-2 rounded-xl border border-dashed border-light-300 dark:border-[#342a21] text-xs font-medium text-black/65 dark:text-stone-300 hover:border-[#b8864d] hover:text-[#b8864d] transition inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('flashcards.addCardBtn') || 'Add custom card'}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default FlashcardDeckViewer;
