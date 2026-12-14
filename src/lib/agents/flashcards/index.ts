import z from 'zod';
import crypto from 'crypto';
import BaseLLM from '@/lib/models/base/llm';
import { recordLlmMetric } from '@/lib/stats/tracker';
import { parseAndValidateObject } from '@/lib/utils/jsonParser';
import {
  flashcardClarifierPrompt,
  flashcardGeneratorPrompt,
} from '@/lib/prompts/flashcards';
import {
  Block,
  FlashcardItem,
  FlashcardScope,
  FlashcardStyle,
} from '@/lib/types';

export interface ConversationMessageInput {
  messageId: string;
  query: string;
  responseBlocks: Block[];
}

export interface FlashcardClarifyInput {
  messages: ConversationMessageInput[];
  scope: FlashcardScope;
  targetMessageId?: string;
  language?: string;
  llm: BaseLLM<any>;
  providerId?: string;
  modelKey?: string;
  userId?: string;
  chatId?: string;
}

export interface FlashcardClarifyResult {
  question: string;
  suggestedTopics: string[];
  suggestedDeckName: string;
}

export interface FlashcardGenerateInput {
  messages: ConversationMessageInput[];
  scope: FlashcardScope;
  targetMessageId?: string;
  focusAreas: string[];
  customInstructions?: string;
  cardCount: number;
  style: FlashcardStyle;
  deckName?: string;
  language?: string;
  llm: BaseLLM<any>;
  providerId?: string;
  modelKey?: string;
  userId?: string;
  chatId?: string;
}

export interface FlashcardGenerateResult {
  deckName: string;
  cards: FlashcardItem[];
}

const clarifierSchema = z.object({
  question: z.string().min(1),
  suggestedTopics: z.array(z.string()).min(1).max(8),
  suggestedDeckName: z.string().optional().default('Study Deck'),
});

const generatorSchema = z.object({
  deckName: z.string().optional().default('Study Deck'),
  cards: z
    .array(
      z.object({
        front: z.string().min(1),
        back: z.string().min(1),
        tags: z.array(z.string()).optional().default([]),
      }),
    )
    .min(1),
});

export const cleanMessageTextForFlashcards = (raw: string): string => {
  if (!raw) return '';
  let text = raw;
  // Strip model reasoning blocks
  text = text.replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '').trim();
  // Strip citation XML tags while removing bracketed citation numbers
  text = text.replace(/<citation\b[^>]*>[\s\S]*?<\/citation>/gi, '');
  text = text.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, '');
  return text.replace(/\n{3,}/g, '\n\n').trim();
};

export const buildConversationContext = (
  messages: ConversationMessageInput[],
  scope: FlashcardScope,
  targetMessageId?: string,
  maxChars: number = 18000,
): string => {
  if (!Array.isArray(messages) || messages.length === 0) return '';

  let selected: ConversationMessageInput[] = [];
  if (scope === 'single' && targetMessageId) {
    const found = messages.find((m) => m.messageId === targetMessageId);
    selected = found ? [found] : messages.slice(-1);
  } else if (scope === 'last') {
    selected = messages.slice(-1);
  } else {
    selected = messages;
  }

  const formattedTurns = selected
    .map((msg, idx) => {
      const blocks = Array.isArray(msg.responseBlocks)
        ? msg.responseBlocks
        : [];
      const answerText = blocks
        .filter(
          (b): b is Block & { type: 'text' } =>
            b?.type === 'text' && typeof b.data === 'string',
        )
        .map((b) => cleanMessageTextForFlashcards(b.data))
        .filter(Boolean)
        .join('\n\n');

      if (!answerText && !msg.query) return '';

      return `[Turn ${idx + 1}]\nUser Question: ${msg.query}\nAssistant Answer:\n${answerText || '(No answer text)'}`;
    })
    .filter(Boolean);

  if (formattedTurns.length === 0) return '';

  // Keep most recent turns if total exceeds maxChars
  const kept: string[] = [];
  let total = 0;
  for (let i = formattedTurns.length - 1; i >= 0; i--) {
    const turn = formattedTurns[i];
    if (total + turn.length <= maxChars || kept.length === 0) {
      kept.unshift(turn.slice(0, maxChars));
      total += turn.length;
    } else {
      break;
    }
  }

  return kept.join('\n\n---\n\n');
};

async function runStructuredObjectWithFallback<T extends z.ZodTypeAny>(
  llm: BaseLLM<any>,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  schema: T,
): Promise<{ output: z.infer<T>; rawCompletion: string }> {
  try {
    const output = await llm.generateObject<T>({
      messages,
      schema,
    });
    const validated = schema.safeParse(output);
    if (validated.success) {
      return {
        output: validated.data,
        rawCompletion: JSON.stringify(validated.data),
      };
    }
  } catch (structuredErr: any) {
    console.warn(
      '[FlashcardsAgent] generateObject failed, falling back to generateText:',
      structuredErr?.message,
    );
  }

  const textRes = await llm.generateText({
    messages: [
      ...messages,
      {
        role: 'user',
        content:
          'Respond strictly with valid JSON only. Do not include markdown fences or commentary outside JSON.',
      },
    ],
  });

  const rawContent = textRes?.content || '';
  const parsed = parseAndValidateObject<z.infer<T>>(
    rawContent,
    schema,
    'FlashcardsAgent',
  );
  return {
    output: parsed,
    rawCompletion: rawContent,
  };
}

const normalizeTag = (tag: string): string => {
  return tag
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .slice(0, 32);
};

export const clarifyFlashcardFocus = async (
  input: FlashcardClarifyInput,
): Promise<FlashcardClarifyResult> => {
  const startTime = performance.now();
  const context = buildConversationContext(
    input.messages,
    input.scope,
    input.targetMessageId,
    12000,
  );

  const fallbackResult: FlashcardClarifyResult = {
    question: '',
    suggestedTopics: [],
    suggestedDeckName:
      (input.messages[0]?.query || 'Study Deck').slice(0, 60).trim() ||
      'Study Deck',
  };

  if (!context) {
    return fallbackResult;
  }

  const languageLine =
    input.language && input.language !== 'auto'
      ? `TARGET OUTPUT LANGUAGE: ${input.language}`
      : 'TARGET OUTPUT LANGUAGE: Match the dominant language of the conversation.';

  const userPrompt = `
${languageLine}

<conversation_context>
${context}
</conversation_context>
`.trim();

  try {
    const { output, rawCompletion } = await runStructuredObjectWithFallback(
      input.llm,
      [
        { role: 'system', content: flashcardClarifierPrompt },
        { role: 'user', content: userPrompt },
      ],
      clarifierSchema,
    );

    const durationMs = Math.round(performance.now() - startTime);
    await recordLlmMetric({
      chatId: input.chatId,
      userId: input.userId,
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: 'Flashcards focus clarification',
      step: 'flashcards_clarifier',
      promptText: userPrompt,
      completionText: rawCompletion,
      durationMs,
      status: 'success',
    });

    const topics = Array.from(
      new Set(
        (output.suggestedTopics || [])
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && t.length <= 100),
      ),
    ).slice(0, 6);

    return {
      question: output.question.trim(),
      suggestedTopics: topics,
      suggestedDeckName:
        (output.suggestedDeckName || fallbackResult.suggestedDeckName)
          .trim()
          .slice(0, 80) || 'Study Deck',
    };
  } catch (err: any) {
    const durationMs = Math.round(performance.now() - startTime);
    console.warn('[FlashcardsClarifier] Clarification skipped:', err?.message);
    await recordLlmMetric({
      chatId: input.chatId,
      userId: input.userId,
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: 'Flashcards focus clarification',
      step: 'flashcards_clarifier',
      promptText: userPrompt,
      durationMs,
      status: 'error',
      errorMessage: err?.message || 'Error clarifying flashcard focus',
    });

    return fallbackResult;
  }
};

export const generateFlashcards = async (
  input: FlashcardGenerateInput,
): Promise<FlashcardGenerateResult> => {
  const startTime = performance.now();
  const context = buildConversationContext(
    input.messages,
    input.scope,
    input.targetMessageId,
    18000,
  );

  if (!context) {
    throw new Error(
      'No conversation content available to generate flashcards.',
    );
  }

  const clampedCount = Math.min(
    Math.max(Math.round(input.cardCount || 10), 1),
    30,
  );
  const focusList = (input.focusAreas || [])
    .map((f) => f.trim())
    .filter(Boolean);

  const languageLine =
    input.language && input.language !== 'auto'
      ? `OUTPUT LANGUAGE: ${input.language}`
      : 'OUTPUT LANGUAGE: Match the dominant language of the conversation.';

  const userPrompt = `
GENERATION SETTINGS:
- TARGET CARD COUNT: ${clampedCount} cards
- CARD STYLE: ${input.style}
- ${languageLine}
${input.deckName ? `- PREFERRED DECK NAME: "${input.deckName.trim()}"` : ''}

<user_focus_instructions>
Selected Focus Areas: ${focusList.length > 0 ? focusList.join('; ') : 'Key concepts and facts across the selected content'}
Additional User Guidance: ${input.customInstructions?.trim() || 'None'}
</user_focus_instructions>

<conversation_context>
${context}
</conversation_context>
`.trim();

  try {
    const { output, rawCompletion } = await runStructuredObjectWithFallback(
      input.llm,
      [
        { role: 'system', content: flashcardGeneratorPrompt },
        { role: 'user', content: userPrompt },
      ],
      generatorSchema,
    );

    const durationMs = Math.round(performance.now() - startTime);
    await recordLlmMetric({
      chatId: input.chatId,
      userId: input.userId,
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: `Generate ${clampedCount} flashcards (${input.style})`,
      step: 'flashcards_generator',
      promptText: userPrompt,
      completionText: rawCompletion,
      durationMs,
      status: 'success',
    });

    const cards: FlashcardItem[] = output.cards
      .slice(0, 40)
      .map((card) => {
        const cleanTags = Array.from(
          new Set((card.tags || []).map(normalizeTag).filter(Boolean)),
        ).slice(0, 4);

        return {
          id: crypto.randomBytes(6).toString('hex'),
          front: cleanMessageTextForFlashcards(card.front),
          back: cleanMessageTextForFlashcards(card.back),
          tags: cleanTags,
        };
      })
      .filter((c) => c.front.length > 0 && c.back.length > 0);

    if (cards.length === 0) {
      throw new Error('The model did not produce any valid flashcards.');
    }

    const deckName = (
      input.deckName?.trim() ||
      output.deckName?.trim() ||
      'Study Deck'
    ).slice(0, 80);

    return {
      deckName,
      cards,
    };
  } catch (err: any) {
    const durationMs = Math.round(performance.now() - startTime);
    await recordLlmMetric({
      chatId: input.chatId,
      userId: input.userId,
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: `Generate ${clampedCount} flashcards (${input.style})`,
      step: 'flashcards_generator',
      promptText: userPrompt,
      durationMs,
      status: 'error',
      errorMessage: err?.message || 'Error generating flashcards',
    });
    throw err;
  }
};
