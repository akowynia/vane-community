import { ResearcherOutput, SearchAgentInput, SearchSources } from './types';
import SessionManager from '@/lib/session';
import { classify } from './classifier';
import Researcher from './researcher';
import { getWriterPrompt } from '@/lib/prompts/search/writer';
import { WidgetExecutor } from './widgets';
import db from '@/lib/db';
import { messages } from '@/lib/db/schema';
import { and, eq, gt } from 'drizzle-orm';
import {
  TextBlock,
  MetricsBlock,
  ClarificationBlock,
  ArtifactEventBlock,
  ChatArtifactRecord,
} from '@/lib/types';
import { getTokenCount } from '@/lib/utils/splitText';
import { recordLlmMetric } from '@/lib/stats/tracker';
import deepResearchEngine from '@/lib/agents/deep-research';
import presentonEngine from '@/lib/agents/presenton';
import {
  createChatArtifact,
  listArtifactsForChat,
  updateChatArtifactWithVersion,
} from '@/lib/artifacts/service';
import {
  ArtifactIntentResult,
  buildArtifactWriterInstructions,
  evaluateArtifactIntentAndClarification,
  extractArtifactUpdate,
  extractLiveArtifactDraft,
  shouldEvaluateArtifactIntent,
  stripArtifactTagForDisplay,
} from '@/lib/agents/artifacts/intentAndClarifier';
import {
  getMimeTypeForArtifact,
  slugifyArtifactTitle,
} from '@/lib/artifacts/helpers';

export const sanitizeCitations = (
  text: string,
  maxValidIndex: number,
): string => {
  if (!text) return text;
  const sanitizeSegment = (segment: string): string => {
    if (maxValidIndex <= 0) {
      return segment.replace(/\[\d+\]/g, '');
    }
    return segment.replace(/\[(\d+)\]/g, (match, p1) => {
      const n = parseInt(p1, 10);
      if (isNaN(n) || n <= 0 || n > maxValidIndex) {
        return '';
      }
      return match;
    });
  };

  // Preserve fenced code blocks (including Mermaid diagrams) and inline code spans
  const segments = text.split(/(```[\s\S]*?(?:```|$)|`[^`\r\n]+`)/g);
  return segments
    .map((segment, idx) => (idx % 2 === 1 ? segment : sanitizeSegment(segment)))
    .join('');
};

class SearchAgent {
  async searchAsync(session: SessionManager, input: SearchAgentInput) {
    try {
      const exists = await db.query.messages.findFirst({
        where: and(
          eq(messages.chatId, input.chatId),
          eq(messages.messageId, input.messageId),
        ),
      });

      if (!exists) {
        await db.insert(messages).values({
          chatId: input.chatId,
          messageId: input.messageId,
          backendId: session.id,
          query: input.followUp,
          createdAt: new Date().toISOString(),
          status: 'answering',
          responseBlocks: [],
        });
      } else {
        await db
          .delete(messages)
          .where(
            and(eq(messages.chatId, input.chatId), gt(messages.id, exists.id)),
          )
          .execute();
        await db
          .update(messages)
          .set({
            status: 'answering',
            backendId: session.id,
            responseBlocks: [],
          })
          .where(
            and(
              eq(messages.chatId, input.chatId),
              eq(messages.messageId, input.messageId),
            ),
          )
          .execute();
      }

      if (input.config.mode === 'deep') {
        const deepStartTime = performance.now();
        let deepTimeToFirstTokenMs: number | undefined;
        let deepTextBlockId: string | null = null;
        let deepSourcesEmitted = false;
        let lastDeepStreamUpdateAt = 0;
        const DEEP_STREAM_UPDATE_INTERVAL_MS = 120;

        const emitDeepSourcesAndComplete = (
          sources: Array<{
            title: string;
            url: string;
            publishedDate?: string;
          }>,
        ) => {
          if (deepSourcesEmitted) return;
          deepSourcesEmitted = true;

          if (sources && sources.length > 0) {
            session.emitBlock({
              id: crypto.randomUUID(),
              type: 'source',
              data: sources.map((s) => ({
                content: s.title,
                metadata: {
                  title: s.title,
                  url: s.url,
                  publishedDate: s.publishedDate,
                },
              })),
            });
          }

          session.emit('data', {
            type: 'researchComplete',
          });
        };

        const deepRes = await deepResearchEngine.runDeepResearch(
          input.followUp,
          input.config.llm,
          session,
          {
            systemInstructions: input.config.systemInstructions,
            maxDepth: 2,
            signal: input.signal,
            onSourcesReady: (sources) => {
              emitDeepSourcesAndComplete(sources);
            },
            onWhitepaperChunk: (fullTextSoFar, delta) => {
              if (deepTimeToFirstTokenMs === undefined && delta) {
                deepTimeToFirstTokenMs = Math.round(
                  performance.now() - deepStartTime,
                );
              }

              if (!deepTextBlockId) {
                const block: TextBlock = {
                  id: crypto.randomUUID(),
                  type: 'text',
                  data: fullTextSoFar,
                };
                session.emitBlock(block);
                deepTextBlockId = block.id;
                lastDeepStreamUpdateAt = performance.now();
              } else {
                const now = performance.now();
                if (
                  now - lastDeepStreamUpdateAt >=
                  DEEP_STREAM_UPDATE_INTERVAL_MS
                ) {
                  lastDeepStreamUpdateAt = now;
                  const block = session.getBlock(
                    deepTextBlockId,
                  ) as TextBlock | null;
                  if (block) {
                    block.data = fullTextSoFar;
                    session.updateBlock(block.id, [
                      {
                        op: 'replace',
                        path: '/data',
                        value: fullTextSoFar,
                      },
                    ]);
                  }
                }
              }
            },
            onWhitepaperReset: () => {
              lastDeepStreamUpdateAt = 0;
              if (deepTextBlockId) {
                const block = session.getBlock(
                  deepTextBlockId,
                ) as TextBlock | null;
                if (block) {
                  block.data = '';
                  session.updateBlock(block.id, [
                    {
                      op: 'replace',
                      path: '/data',
                      value: '',
                    },
                  ]);
                }
              }
            },
          },
        );

        emitDeepSourcesAndComplete(deepRes.sources || []);

        const finalWhitepaper = sanitizeCitations(
          deepRes.whitepaper,
          deepRes.sources?.length || 0,
        );

        if (!deepTextBlockId) {
          const block: TextBlock = {
            id: crypto.randomUUID(),
            type: 'text',
            data: finalWhitepaper,
          };
          session.emitBlock(block);
          deepTextBlockId = block.id;
        } else {
          const block = session.getBlock(deepTextBlockId) as TextBlock | null;
          if (block && block.data !== finalWhitepaper) {
            block.data = finalWhitepaper;
            session.updateBlock(block.id, [
              {
                op: 'replace',
                path: '/data',
                value: finalWhitepaper,
              },
            ]);
          }
        }

        const totalDurationMs = Math.round(performance.now() - deepStartTime);
        const promptText = deepRes.promptText || input.followUp;
        const promptTokens = getTokenCount(promptText);
        const completionTokens = getTokenCount(finalWhitepaper);
        const totalTokens = promptTokens + completionTokens;

        await recordLlmMetric({
          chatId: input.chatId,
          messageId: input.messageId,
          providerId: input.config.providerId || 'default',
          modelKey: input.config.modelKey || 'default',
          query: input.followUp,
          step: 'answer',
          promptText,
          promptTokens,
          completionText: finalWhitepaper,
          completionTokens,
          totalTokens,
          durationMs: totalDurationMs,
          timeToFirstTokenMs: deepTimeToFirstTokenMs,
          optimizationMode: input.config.mode,
          status: 'success',
        });

        session.emitBlock({
          id: crypto.randomUUID(),
          type: 'metrics',
          data: {
            modelKey: input.config.modelKey || 'default',
            providerId: input.config.providerId || 'default',
            durationMs: totalDurationMs,
            promptTokens,
            completionTokens,
            totalTokens,
          },
        });

        session.emit('end', {});

        await db
          .update(messages)
          .set({
            status: 'completed',
            responseBlocks: session.getAllBlocks(),
          })
          .where(
            and(
              eq(messages.chatId, input.chatId),
              eq(messages.messageId, input.messageId),
            ),
          )
          .execute();

        return;
      }

      if (input.config.mode === 'presentation') {
        const presRes = await presentonEngine.runPresentationPipeline(
          input.followUp,
          input.config.llm,
          session,
          {
            systemInstructions: input.config.systemInstructions,
            signal: input.signal,
          },
        );

        session.emit('data', {
          type: 'researchComplete',
        });

        const block: TextBlock = {
          id: crypto.randomUUID(),
          type: 'text',
          data: presRes.content,
        };
        session.emitBlock(block);

        if (presRes.sources && presRes.sources.length > 0) {
          session.emitBlock({
            id: crypto.randomUUID(),
            type: 'source',
            data: presRes.sources.map((s) => ({
              content: s.title,
              metadata: {
                title: s.title,
                url: s.url,
                publishedDate: s.publishedDate,
              },
            })),
          });
        }

        session.emit('end', {});

        await db
          .update(messages)
          .set({
            status: 'completed',
            responseBlocks: session.getAllBlocks(),
          })
          .where(
            and(
              eq(messages.chatId, input.chatId),
              eq(messages.messageId, input.messageId),
            ),
          )
          .execute();

        return;
      }

      // Artifact intent detection & optional clarification gate (only when Artifacts Beta is enabled)
      const isArtifactsBetaActive = input.artifactsEnabled === true;
      const existingChatArtifacts = isArtifactsBetaActive
        ? await listArtifactsForChat(input.chatId)
        : [];
      let artifactIntent: ArtifactIntentResult | null = null;
      let targetArtifact: ChatArtifactRecord | null = null;

      const evaluateArtifacts =
        isArtifactsBetaActive &&
        shouldEvaluateArtifactIntent({
          query: input.followUp,
          existingArtifacts: existingChatArtifacts,
          targetArtifactId: input.artifactOptions?.targetArtifactId,
          explicitMode: input.artifactOptions?.mode,
          explicitKind: input.artifactOptions?.kind,
          explicitFormat: input.artifactOptions?.targetFormat,
          hasClarificationResponse: Boolean(
            input.artifactOptions?.clarificationResponse,
          ),
        });

      if (evaluateArtifacts) {
        const recentHistoryText = input.chatHistory
          .slice(-4)
          .map((m) => `${m.role}: ${(m.content || '').slice(0, 600)}`)
          .join('\n');

        artifactIntent = await evaluateArtifactIntentAndClarification({
          query: input.followUp,
          existingArtifacts: existingChatArtifacts,
          targetArtifactId: input.artifactOptions?.targetArtifactId,
          explicitMode: input.artifactOptions?.mode,
          explicitKind: input.artifactOptions?.kind,
          explicitFormat: input.artifactOptions?.targetFormat,
          explicitTone: input.artifactOptions?.tone,
          clarificationPolicy: input.artifactOptions?.clarificationPolicy,
          skipClarification: input.artifactOptions?.skipClarification,
          clarificationResponse: input.artifactOptions?.clarificationResponse,
          recentHistoryText,
          llm: input.config.llm,
          providerId: input.config.providerId,
          modelKey: input.config.modelKey,
        });

        if (artifactIntent.intent !== 'none') {
          if (artifactIntent.targetArtifactId) {
            targetArtifact =
              existingChatArtifacts.find(
                (a) => a.id === artifactIntent!.targetArtifactId,
              ) || null;
          }

          if (artifactIntent.needsClarification) {
            const clarifBlock: ClarificationBlock = {
              id: crypto.randomUUID(),
              type: 'clarification',
              data: {
                id: crypto.randomUUID(),
                question: artifactIntent.question,
                options: artifactIntent.options,
                status: 'pending',
                originalQuery: input.followUp,
                targetArtifactId: artifactIntent.targetArtifactId,
                targetKind: artifactIntent.kind,
                targetMode: artifactIntent.mode,
                targetFormat: artifactIntent.targetFormat,
              },
            };

            session.emit('data', { type: 'researchComplete' });
            session.emitBlock(clarifBlock);
            session.emit('end', {});

            await db
              .update(messages)
              .set({
                status: 'completed',
                responseBlocks: session.getAllBlocks(),
              })
              .where(
                and(
                  eq(messages.chatId, input.chatId),
                  eq(messages.messageId, input.messageId),
                ),
              )
              .execute();

            return;
          }
        }
      }

      const isArtifactTurn = Boolean(
        artifactIntent && artifactIntent.intent !== 'none',
      );
      const effectiveArtifactSources =
        isArtifactTurn && input.config.sources.length === 0
          ? (['web'] as SearchSources[])
          : input.config.sources;

      let classification = await classify({
        chatHistory: input.chatHistory,
        enabledSources: effectiveArtifactSources,
        query: input.followUp,
        llm: input.config.llm,
        providerId: input.config.providerId,
        modelKey: input.config.modelKey,
      });

      if (isArtifactTurn && artifactIntent) {
        artifactIntent.needsResearch = true;
        classification = {
          ...classification,
          classification: {
            ...classification.classification,
            skipSearch: false,
          },
        };
      }

      const widgetPromise = WidgetExecutor.executeAll({
        classification,
        chatHistory: input.chatHistory,
        followUp: input.followUp,
        llm: input.config.llm,
      }).then((widgetOutputs) => {
        widgetOutputs.forEach((o) => {
          session.emitBlock({
            id: crypto.randomUUID(),
            type: 'widget',
            data: {
              widgetType: o.type,
              params: o.data,
            },
          });
        });
        return widgetOutputs;
      });

      let searchPromise: Promise<ResearcherOutput> | null = null;

      if (!classification.classification.skipSearch) {
        const researcher = new Researcher();
        const effectiveResearchConfig =
          isArtifactTurn && input.config.sources.length === 0
            ? { ...input.config, sources: ['web' as const] }
            : input.config;
        searchPromise = researcher.research(session, {
          chatHistory: input.chatHistory,
          followUp: input.followUp,
          classification: classification,
          config: effectiveResearchConfig,
          signal: input.signal,
        });
      }

      const [widgetOutputs, searchResults] = await Promise.all([
        widgetPromise,
        searchPromise,
      ]);

      session.emit('data', {
        type: 'researchComplete',
      });

      const contextWindow = input.config.llm.getContextWindow?.();
      const maxSearchContextTokens = contextWindow
        ? Math.min(12000, Math.max(1500, Math.floor(contextWindow * 0.55)))
        : 12000;
      const maxHistoryTokens = contextWindow
        ? Math.min(4000, Math.max(800, Math.floor(contextWindow * 0.2)))
        : 4000;

      const boundedChatHistory = (() => {
        const recent = input.chatHistory.slice(-6);
        const kept: typeof recent = [];
        let historyTokens = 0;

        for (let i = recent.length - 1; i >= 0; i--) {
          const msg = recent[i];
          const msgTokens = getTokenCount(msg.content || '');
          if (historyTokens + msgTokens <= maxHistoryTokens) {
            kept.unshift(msg);
            historyTokens += msgTokens;
          } else if (kept.length === 0) {
            const approxChars = Math.max(200, maxHistoryTokens * 3);
            kept.unshift({
              ...msg,
              content: (msg.content || '').slice(-approxChars),
            });
            break;
          } else {
            break;
          }
        }
        return kept;
      })();

      let finalContext =
        '<Query to be answered without searching; Search not made>';

      if (
        searchResults &&
        searchResults.searchFindings &&
        searchResults.searchFindings.length > 0
      ) {
        let accumulatedTokens = 0;
        const validFindings: string[] = [];
        const domainTokenCounts = new Map<string, number>();
        const MAX_PER_DOMAIN_TOKENS = Math.min(
          2000,
          Math.max(600, Math.floor(maxSearchContextTokens * 0.25)),
        );

        for (let i = 0; i < searchResults.searchFindings.length; i++) {
          const f = searchResults.searchFindings[i];
          const rawUrl = f.metadata?.url || '';
          let domain = '';
          try {
            domain = new URL(rawUrl).hostname
              .toLowerCase()
              .replace(/^www\./, '');
          } catch {}

          const currentDomainTokens = domain
            ? domainTokenCounts.get(domain) || 0
            : 0;
          if (domain && currentDomainTokens >= MAX_PER_DOMAIN_TOKENS) {
            continue;
          }

          const dateAttr = f.metadata?.publishedDate
            ? ` date="${f.metadata.publishedDate}"`
            : '';
          const entry = `<result index=${i + 1} title="${f.metadata.title}"${dateAttr}>${f.content}</result>`;
          const entryTokens = getTokenCount(entry);
          if (
            accumulatedTokens + entryTokens > maxSearchContextTokens &&
            validFindings.length > 0
          ) {
            break;
          }
          validFindings.push(entry);
          accumulatedTokens += entryTokens;
          if (domain) {
            domainTokenCounts.set(domain, currentDomainTokens + entryTokens);
          }
        }
        finalContext = validFindings.join('\n');
      }

      const widgetContext = widgetOutputs
        .map((o) => {
          return `<result>${o.llmContext}</result>`;
        })
        .join('\n-------------\n');

      const artifactWriterPrompt =
        isArtifactTurn && artifactIntent && artifactIntent.intent !== 'none'
          ? buildArtifactWriterInstructions({
              intent: artifactIntent.intent,
              kind: targetArtifact?.kind || artifactIntent.kind,
              mode: artifactIntent.mode || targetArtifact?.mode || 'general',
              targetFormat:
                artifactIntent.targetFormat || targetArtifact?.targetFormat,
              tone: artifactIntent.tone,
              documentConfig: input.artifactOptions?.documentConfig,
              suggestedTitle: artifactIntent.suggestedTitle,
              language: targetArtifact?.language || artifactIntent.language,
              targetArtifact,
              clarificationResponse:
                input.artifactOptions?.clarificationResponse,
            })
          : '';

      const effectiveSystemInstructions =
        [
          input.config.systemInstructions !== 'None'
            ? input.config.systemInstructions
            : '',
          artifactWriterPrompt,
        ]
          .filter(Boolean)
          .join('\n\n') || 'None';

      const buildWriterPrompt = (ctx: string) => {
        const finalContextWithWidgets = `<search_results note="These are the search results and assistant can cite these">\n${ctx}\n</search_results>\n<widgets_result noteForAssistant="Its output is already showed to the user, assistant can use this information to answer the query but do not CITE this as a souce">\n${widgetContext}\n</widgets_result>`;
        return getWriterPrompt(
          finalContextWithWidgets,
          effectiveSystemInstructions,
          input.config.mode,
          searchResults?.isTokenLimitReached,
        );
      };

      let writerPrompt = buildWriterPrompt(finalContext);

      const streamStartTime = performance.now();
      let timeToFirstTokenMs: number | undefined = undefined;
      let fullResponseText = '';
      let activeResponseBlockId: string | null = null;

      const streamingArtifactId =
        isArtifactTurn && artifactIntent
          ? targetArtifact?.id || crypto.randomUUID()
          : null;
      const liveBaseSources = searchResults?.searchFindings || [];
      let lastArtifactEmitMs = 0;
      let lastEmittedDraftContent = '';

      const emitLiveArtifactSnapshot = (
        overrides: Partial<ChatArtifactRecord>,
      ) => {
        if (!isArtifactTurn || !artifactIntent || !streamingArtifactId) return;
        const nowIso = new Date().toISOString();
        const baseTitle =
          targetArtifact?.title || artifactIntent.suggestedTitle;
        const baseKind = targetArtifact?.kind || artifactIntent.kind;
        const baseMode =
          overrides.mode ||
          artifactIntent.mode ||
          targetArtifact?.mode ||
          'general';
        const baseLang =
          overrides.language !== undefined
            ? overrides.language
            : targetArtifact?.language || artifactIntent.language;
        const nextTitle = overrides.title || baseTitle;
        const nextKind = overrides.kind || baseKind;

        session.emit('data', {
          type: 'artifactStreaming',
          artifact: {
            id: streamingArtifactId,
            chatId: input.chatId,
            userId: input.userId || null,
            title: nextTitle,
            slug: slugifyArtifactTitle(nextTitle),
            kind: nextKind,
            mode: baseMode,
            targetFormat:
              artifactIntent.targetFormat ||
              targetArtifact?.targetFormat ||
              null,
            language: baseLang || null,
            mimeType: getMimeTypeForArtifact(nextKind, baseLang),
            content: overrides.content ?? targetArtifact?.content ?? '',
            docxStyleConfig:
              input.artifactOptions?.documentConfig ||
              targetArtifact?.docxStyleConfig ||
              {},
            currentVersion: targetArtifact
              ? targetArtifact.currentVersion + 1
              : 1,
            sourceMessageId: input.messageId,
            sources: liveBaseSources,
            createdAt: targetArtifact?.createdAt || nowIso,
            updatedAt: nowIso,
          } satisfies ChatArtifactRecord,
        });
      };

      if (input.signal?.aborted) return;

      if (isArtifactTurn && artifactIntent && streamingArtifactId) {
        emitLiveArtifactSnapshot({ content: targetArtifact?.content || '' });
      }

      const runWriterStream = async (
        promptToUse: string,
        historyToUse = boundedChatHistory,
      ) => {
        const answerStream = input.config.llm.streamText({
          messages: [
            {
              role: 'system',
              content: promptToUse,
            },
            ...historyToUse,
            {
              role: 'user',
              content: input.followUp,
            },
          ],
          signal: input.signal,
        });

        for await (const chunk of answerStream) {
          if (input.signal?.aborted) {
            break;
          }
          if (timeToFirstTokenMs === undefined && chunk.contentChunk) {
            timeToFirstTokenMs = Math.round(
              performance.now() - streamStartTime,
            );
          }

          fullResponseText += chunk.contentChunk;

          const visibleChunkText = isArtifactTurn
            ? stripArtifactTagForDisplay(fullResponseText)
            : fullResponseText;

          if (!activeResponseBlockId) {
            const block: TextBlock = {
              id: crypto.randomUUID(),
              type: 'text',
              data: visibleChunkText,
            };

            session.emitBlock(block);

            activeResponseBlockId = block.id;
          } else {
            const block = session.getBlock(
              activeResponseBlockId,
            ) as TextBlock | null;

            if (!block) {
              continue;
            }

            block.data = visibleChunkText;

            session.updateBlock(block.id, [
              {
                op: 'replace',
                path: '/data',
                value: block.data,
              },
            ]);
          }

          if (isArtifactTurn && artifactIntent && streamingArtifactId) {
            const nowMs = Date.now();
            if (nowMs - lastArtifactEmitMs >= 120) {
              const liveDraft = extractLiveArtifactDraft(fullResponseText, {
                title: targetArtifact?.title || artifactIntent.suggestedTitle,
                kind: targetArtifact?.kind || artifactIntent.kind,
                mode: artifactIntent.mode || targetArtifact?.mode || 'general',
                language: targetArtifact?.language || artifactIntent.language,
              });
              if (liveDraft && liveDraft.content !== lastEmittedDraftContent) {
                lastArtifactEmitMs = nowMs;
                lastEmittedDraftContent = liveDraft.content;
                emitLiveArtifactSnapshot({
                  title: liveDraft.title,
                  kind: liveDraft.kind,
                  mode: liveDraft.mode,
                  language: liveDraft.language,
                  content: liveDraft.content,
                });
              }
            }
          }
        }
      };

      const finalizeArtifactFromResponse = async (responseText: string) => {
        if (
          isArtifactTurn &&
          artifactIntent &&
          artifactIntent.intent !== 'none' &&
          !input.signal?.aborted
        ) {
          const parsedArtifact = extractArtifactUpdate(
            responseText,
            {
              title: targetArtifact?.title || artifactIntent.suggestedTitle,
              kind: targetArtifact?.kind || artifactIntent.kind,
              mode: artifactIntent.mode || targetArtifact?.mode || 'general',
              language: targetArtifact?.language || artifactIntent.language,
            },
            { allowFallbackDocument: true },
          );

          if (parsedArtifact) {
            if (activeResponseBlockId) {
              const block = session.getBlock(
                activeResponseBlockId,
              ) as TextBlock | null;
              if (block) {
                block.data = parsedArtifact.chatDisplayText;
                session.updateBlock(block.id, [
                  {
                    op: 'replace',
                    path: '/data',
                    value: parsedArtifact.chatDisplayText,
                  },
                ]);
              }
            }

            const sourcesList = searchResults?.searchFindings || [];

            if (targetArtifact) {
              const updatedRes = await updateChatArtifactWithVersion({
                artifactId: targetArtifact.id,
                title: parsedArtifact.title,
                kind: parsedArtifact.kind,
                mode: parsedArtifact.mode,
                targetFormat:
                  artifactIntent.targetFormat || targetArtifact.targetFormat,
                language: parsedArtifact.language,
                content: parsedArtifact.content,
                docxStyleConfig:
                  input.artifactOptions?.documentConfig || undefined,
                sourceMessageId: input.messageId,
                sources: sourcesList,
                prompt: input.followUp,
                summary: parsedArtifact.summary,
                author: 'ai',
              });

              const eventBlock: ArtifactEventBlock = {
                id: crypto.randomUUID(),
                type: 'artifact_event',
                data: {
                  artifactId: updatedRes.artifact.id,
                  title: updatedRes.artifact.title,
                  kind: updatedRes.artifact.kind,
                  mode: updatedRes.artifact.mode,
                  targetFormat: updatedRes.artifact.targetFormat,
                  action: 'updated',
                  versionNumber: updatedRes.versionNumber,
                  summary: parsedArtifact.summary,
                  addedLines: updatedRes.addedLines,
                  removedLines: updatedRes.removedLines,
                },
              };
              session.emitBlock(eventBlock);
              session.emit('data', {
                type: 'artifactUpdated',
                artifact: updatedRes.artifact,
              });
            } else {
              const createdRes = await createChatArtifact({
                id: streamingArtifactId || undefined,
                chatId: input.chatId,
                userId: input.userId || null,
                title: parsedArtifact.title,
                kind: parsedArtifact.kind,
                mode: parsedArtifact.mode,
                targetFormat: artifactIntent.targetFormat,
                language: parsedArtifact.language,
                content: parsedArtifact.content,
                docxStyleConfig:
                  input.artifactOptions?.documentConfig || undefined,
                sourceMessageId: input.messageId,
                sources: sourcesList,
                prompt: input.followUp,
                summary: parsedArtifact.summary,
                author: 'ai',
              });

              const eventBlock: ArtifactEventBlock = {
                id: crypto.randomUUID(),
                type: 'artifact_event',
                data: {
                  artifactId: createdRes.artifact.id,
                  title: createdRes.artifact.title,
                  kind: createdRes.artifact.kind,
                  mode: createdRes.artifact.mode,
                  targetFormat: createdRes.artifact.targetFormat,
                  action: 'created',
                  versionNumber: createdRes.versionNumber,
                  summary: parsedArtifact.summary,
                },
              };
              session.emitBlock(eventBlock);
              session.emit('data', {
                type: 'artifactUpdated',
                artifact: createdRes.artifact,
              });
            }
          }
        } else if (activeResponseBlockId) {
          const block = session.getBlock(
            activeResponseBlockId,
          ) as TextBlock | null;
          if (block && block.data !== responseText) {
            block.data = responseText;
            session.updateBlock(block.id, [
              {
                op: 'replace',
                path: '/data',
                value: responseText,
              },
            ]);
          }
        }
      };

      try {
        await runWriterStream(writerPrompt);

        // Sanitize citations if any hallucinated source indices were generated
        const maxSourcesCount = searchResults?.searchFindings?.length || 0;
        const sanitizedResponse = sanitizeCitations(
          fullResponseText,
          maxSourcesCount,
        );
        if (sanitizedResponse !== fullResponseText) {
          fullResponseText = sanitizedResponse;
        }

        await finalizeArtifactFromResponse(fullResponseText);

        const totalDurationMs = Math.round(performance.now() - streamStartTime);
        const promptText =
          writerPrompt +
          '\n' +
          input.chatHistory.map((m) => m.content).join('\n') +
          '\n' +
          input.followUp;

        const promptTokens = getTokenCount(promptText);
        const completionTokens = getTokenCount(fullResponseText);
        const totalTokens = promptTokens + completionTokens;

        await recordLlmMetric({
          chatId: input.chatId,
          messageId: input.messageId,
          providerId: input.config.providerId || 'default',
          modelKey: input.config.modelKey || 'default',
          query: input.followUp,
          step: 'answer',
          promptText,
          promptTokens,
          completionText: fullResponseText,
          completionTokens,
          totalTokens,
          durationMs: totalDurationMs,
          timeToFirstTokenMs,
          optimizationMode: input.config.mode,
          status: 'success',
        });

        const metricsBlock: MetricsBlock = {
          id: crypto.randomUUID(),
          type: 'metrics',
          data: {
            modelKey: input.config.modelKey || 'default',
            providerId: input.config.providerId || 'default',
            durationMs: totalDurationMs,
            promptTokens,
            completionTokens,
            totalTokens,
          },
        };

        session.emitBlock(metricsBlock);
      } catch (streamError: any) {
        if (input.signal?.aborted || streamError?.name === 'AbortError') {
          throw streamError;
        }

        const errorMsg = streamError?.message || '';
        const causeCode = streamError?.cause?.code || streamError?.code;
        const isContextOverflow =
          errorMsg.includes('exceeds the available context size') ||
          errorMsg.includes('exceed_context_size_error') ||
          errorMsg.includes('context_length_exceeded') ||
          errorMsg.includes('maximum context length') ||
          errorMsg.includes('token count exceeds') ||
          errorMsg.includes('prompt is too long') ||
          errorMsg.includes('too many tokens') ||
          streamError?.code === 400 ||
          streamError?.status === 400 ||
          streamError?.statusCode === 400 ||
          streamError?.status_code === 400;

        const isTimeoutError =
          streamError?.name === 'HeadersTimeoutError' ||
          streamError?.name === 'BodyTimeoutError' ||
          streamError?.name === 'TimeoutError' ||
          errorMsg.includes('Headers Timeout') ||
          errorMsg.includes('Body Timeout') ||
          causeCode === 'UND_ERR_HEADERS_TIMEOUT' ||
          causeCode === 'UND_ERR_BODY_TIMEOUT';

        if (
          (isContextOverflow || (isTimeoutError && !activeResponseBlockId)) &&
          searchResults?.searchFindings?.length
        ) {
          console.warn(
            `${isTimeoutError ? 'Writer stream timed out' : 'Context length exceeded'} in writer stream, retrying with truncated context...`,
          );
          try {
            // Emergency truncation: take only the top 5 sources, max 800 chars each
            const conciseContext = searchResults.searchFindings
              .slice(0, 5)
              .map((f, index) => {
                const dateAttr = f.metadata?.publishedDate
                  ? ` date="${f.metadata.publishedDate}"`
                  : '';
                return `<result index=${index + 1} title="${f.metadata.title}"${dateAttr}>${(f.content || '').slice(0, 800)}</result>`;
              })
              .join('\n');
            const fallbackPrompt = buildWriterPrompt(conciseContext);
            fullResponseText = '';
            if (activeResponseBlockId) {
              const block = session.getBlock(
                activeResponseBlockId,
              ) as TextBlock | null;
              if (block) {
                block.data = '';
                session.updateBlock(block.id, [
                  {
                    op: 'replace',
                    path: '/data',
                    value: '',
                  },
                ]);
              }
            }
            await runWriterStream(fallbackPrompt, []);

            const fallbackSourcesCount = Math.min(
              5,
              searchResults.searchFindings.length,
            );
            const sanitizedFallback = sanitizeCitations(
              fullResponseText,
              fallbackSourcesCount,
            );
            if (
              sanitizedFallback !== fullResponseText &&
              activeResponseBlockId
            ) {
              const block = session.getBlock(
                activeResponseBlockId,
              ) as TextBlock | null;
              if (block) {
                block.data = sanitizedFallback;
                session.updateBlock(block.id, [
                  {
                    op: 'replace',
                    path: '/data',
                    value: sanitizedFallback,
                  },
                ]);
              }
              fullResponseText = sanitizedFallback;
            }

            await finalizeArtifactFromResponse(fullResponseText);

            const fallbackDurationMs = Math.round(
              performance.now() - streamStartTime,
            );
            const fallbackPromptTokens = getTokenCount(fallbackPrompt);
            const fallbackCompletionTokens = getTokenCount(fullResponseText);
            const fallbackTotalTokens =
              fallbackPromptTokens + fallbackCompletionTokens;

            await recordLlmMetric({
              chatId: input.chatId,
              messageId: input.messageId,
              providerId: input.config.providerId || 'default',
              modelKey: input.config.modelKey || 'default',
              query: input.followUp,
              step: 'answer',
              promptText: fallbackPrompt,
              promptTokens: fallbackPromptTokens,
              completionText: fullResponseText,
              completionTokens: fallbackCompletionTokens,
              totalTokens: fallbackTotalTokens,
              durationMs: fallbackDurationMs,
              optimizationMode: input.config.mode,
              status: 'success',
            });

            const fallbackMetricsBlock: MetricsBlock = {
              id: crypto.randomUUID(),
              type: 'metrics',
              data: {
                modelKey: input.config.modelKey || 'default',
                providerId: input.config.providerId || 'default',
                durationMs: fallbackDurationMs,
                promptTokens: fallbackPromptTokens,
                completionTokens: fallbackCompletionTokens,
                totalTokens: fallbackTotalTokens,
              },
            };
            session.emitBlock(fallbackMetricsBlock);
            session.emit('end', {});
            await db
              .update(messages)
              .set({
                status: 'completed',
                responseBlocks: session.getAllBlocks(),
              })
              .where(
                and(
                  eq(messages.chatId, input.chatId),
                  eq(messages.messageId, input.messageId),
                ),
              )
              .execute();
            return;
          } catch (retryError) {
            console.error('Fallback truncated writer also failed:', retryError);
          }
        }

        const totalDurationMs = Math.round(performance.now() - streamStartTime);
        await recordLlmMetric({
          chatId: input.chatId,
          messageId: input.messageId,
          providerId: input.config.providerId || 'default',
          modelKey: input.config.modelKey || 'default',
          query: input.followUp,
          step: 'answer',
          durationMs: totalDurationMs,
          optimizationMode: input.config.mode,
          status: 'error',
          errorMessage: streamError?.message || 'Error streaming LLM response',
        });
        throw streamError;
      }

      session.emit('end', {});

      await db
        .update(messages)
        .set({
          status: 'completed',
          responseBlocks: session.getAllBlocks(),
        })
        .where(
          and(
            eq(messages.chatId, input.chatId),
            eq(messages.messageId, input.messageId),
          ),
        )
        .execute();
    } catch (err: any) {
      console.error('Error during searchAsync execution:', err);
      session.emit('error', {
        data:
          err?.message || 'An error occurred while processing your request.',
      });

      try {
        await db
          .update(messages)
          .set({
            status: 'error',
            responseBlocks: session.getAllBlocks(),
          })
          .where(
            and(
              eq(messages.chatId, input.chatId),
              eq(messages.messageId, input.messageId),
            ),
          )
          .execute();
      } catch (dbErr) {
        console.error(
          'Failed to update message error status in database:',
          dbErr,
        );
      }
    }
  }
}

export default SearchAgent;
