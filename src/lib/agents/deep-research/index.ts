import { searchSearxng } from '@/lib/searxng';
import Scraper, { getScraperEngineLabel } from '@/lib/scraper';
import BaseLLM from '@/lib/models/base/llm';
import SessionManager from '@/lib/session';
import { Chunk, ResearchBlock, ResearchBlockSubStep } from '@/lib/types';
import { getTokenCount } from '@/lib/utils/splitText';
import {
  getCalloutPromptRules,
  getMermaidPromptRules,
} from '@/lib/prompts/shared/formatting';
import crypto from 'crypto';
import {
  DeepResearchPlan,
  DeepResearchFinding,
  DeepResearchResult,
  DeepResearchProgress,
} from './types';

const MAX_PLAN_HYPOTHESES = 4;
const MAX_QUERIES_PER_HYPOTHESIS = 3;
const MAX_QUERY_LENGTH = 300;
const MAX_WHITEPAPER_FINDINGS = 25;
const MAX_SYNTHESIS_CONTINUATIONS = 2;

export const stripOverlapPrefix = (
  existing: string,
  addition: string,
): string => {
  if (!existing || !addition) return addition;
  const tail = existing.slice(-200);
  const maxCheck = Math.min(tail.length, addition.length);
  for (let len = maxCheck; len >= 16; len--) {
    if (tail.endsWith(addition.slice(0, len))) {
      return addition.slice(len);
    }
  }
  return addition;
};

const createAbortError = () =>
  new DOMException('The operation was aborted.', 'AbortError');

const isAbortError = (err: unknown, signal?: AbortSignal): boolean =>
  Boolean(signal?.aborted) || (err as any)?.name === 'AbortError';

const throwIfAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) {
    throw createAbortError();
  }
};

const isSafeHttpUrl = (rawUrl: unknown): rawUrl is string => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const stripThinkingTags = (text: string): string =>
  (text || '')
    .replace(
      /<(?:think|thought|thinking)>[\s\S]*?<\/(?:think|thought|thinking)>/gi,
      '',
    )
    .replace(/<(?:think|thought|thinking)>[\s\S]*$/gi, '')
    .trim();

export const parsePlanJson = (rawContent: string): any => {
  const withoutThinking = stripThinkingTags(rawContent);
  const withoutFences = withoutThinking
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    const firstBrace = withoutFences.indexOf('{');
    const lastBrace = withoutFences.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Failed to parse JSON plan from LLM output');
  }
};

const isContextOverflowError = (err: any): boolean => {
  const msg = err?.message || '';
  return (
    msg.includes('exceeds the available context size') ||
    msg.includes('exceed_context_size_error') ||
    msg.includes('context_length_exceeded') ||
    msg.includes('maximum context length') ||
    msg.includes('token count exceeds') ||
    msg.includes('prompt is too long') ||
    msg.includes('too many tokens') ||
    err?.code === 400 ||
    err?.status === 400 ||
    err?.statusCode === 400 ||
    err?.status_code === 400
  );
};

const isStreamTimeoutError = (err: any): boolean => {
  const msg = err?.message || '';
  const causeCode = err?.cause?.code || err?.code;
  return (
    err?.name === 'HeadersTimeoutError' ||
    err?.name === 'BodyTimeoutError' ||
    err?.name === 'TimeoutError' ||
    msg.includes('Headers Timeout') ||
    msg.includes('Body Timeout') ||
    causeCode === 'UND_ERR_HEADERS_TIMEOUT' ||
    causeCode === 'UND_ERR_BODY_TIMEOUT'
  );
};

export interface DeepResearchRunOptions {
  systemInstructions?: string;
  maxDepth?: number;
  signal?: AbortSignal;
  onSourcesReady?: (
    sources: Array<{
      title: string;
      url: string;
      publishedDate?: string;
      scraperEngine?: string;
      searchEngine?: string;
    }>,
  ) => void;
  onWhitepaperChunk?: (fullTextSoFar: string, delta: string) => void;
  onWhitepaperReset?: () => void;
}

export class DeepResearchEngine {
  private pushResearchStep(
    session: SessionManager,
    researchBlockId: string | undefined,
    step: ResearchBlockSubStep,
  ) {
    if (!researchBlockId) return;
    const block = session.getBlock(researchBlockId) as
      | ResearchBlock
      | undefined;
    if (!block || block.type !== 'research') return;
    block.data.subSteps.push(step);
    session.updateBlock(researchBlockId, [
      {
        op: 'replace',
        path: '/data/subSteps',
        value: block.data.subSteps,
      },
    ]);
  }

  /**
   * Step 1: Formulate a structured investigative research plan
   */
  async formulatePlan(
    query: string,
    llm: BaseLLM<any>,
    systemInstructions?: string,
    signal?: AbortSignal,
  ): Promise<DeepResearchPlan> {
    throwIfAborted(signal);

    const prompt = `You are a Principal Research Architect. Deconstruct the following complex research inquiry into 3 focused investigative hypotheses/angles.

Query: "${query}"

Return STRICT JSON in the following format:
{
  "executiveFocus": "Brief 1-sentence statement of core objective",
  "hypotheses": [
    {
      "id": "h1",
      "topic": "Concise topic title",
      "angle": "What specific aspect, mechanism or comparison to investigate",
      "queries": ["Primary search query 1", "Primary search query 2"]
    }
  ]
}`;

    try {
      const res = await llm.generateText({
        messages: [
          {
            role: 'system',
            content:
              systemInstructions && systemInstructions !== 'None'
                ? `${systemInstructions}\n\nYou are a deep research planner. Output strict valid JSON only.`
                : 'You are a deep research planner. Output strict valid JSON only.',
          },
          { role: 'user', content: prompt },
        ],
        signal,
      });

      throwIfAborted(signal);

      const parsed = parsePlanJson(res.content || '');
      const rawHypotheses = Array.isArray(parsed?.hypotheses)
        ? parsed.hypotheses.slice(0, MAX_PLAN_HYPOTHESES)
        : [];

      if (rawHypotheses.length === 0) {
        throw new Error('Empty hypotheses list in plan');
      }

      return {
        query,
        executiveFocus:
          typeof parsed.executiveFocus === 'string' &&
          parsed.executiveFocus.trim()
            ? parsed.executiveFocus.trim()
            : query,
        hypotheses: rawHypotheses.map((h: any, idx: number) => {
          const validQueries = Array.isArray(h?.queries)
            ? h.queries
                .filter(
                  (q: unknown): q is string =>
                    typeof q === 'string' && q.trim().length > 0,
                )
                .map((q: string) => q.trim().slice(0, MAX_QUERY_LENGTH))
                .slice(0, MAX_QUERIES_PER_HYPOTHESIS)
            : [];

          return {
            id:
              typeof h?.id === 'string' && h.id.trim()
                ? h.id.trim()
                : `h${idx + 1}`,
            topic:
              typeof h?.topic === 'string' && h.topic.trim()
                ? h.topic.trim()
                : `Investigation Branch ${idx + 1}`,
            angle: typeof h?.angle === 'string' ? h.angle.trim() : '',
            queries:
              validQueries.length > 0
                ? validQueries
                : [query.slice(0, MAX_QUERY_LENGTH)],
            findingsCount: 0,
            status: 'pending' as const,
          };
        }),
      };
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw createAbortError();
      }

      // Fallback plan if JSON parsing or planning call fails
      return {
        query,
        executiveFocus: `Comprehensive investigation into ${query}`,
        hypotheses: [
          {
            id: 'h1',
            topic: 'Overview and Core Foundations',
            angle:
              'Foundational concepts, current state, and fundamental principles',
            queries: [query, `${query} overview`],
            findingsCount: 0,
            status: 'pending',
          },
          {
            id: 'h2',
            topic: 'Technical Analysis and Comparison',
            angle:
              'Architecture, methodologies, trade-offs, and empirical benchmarks',
            queries: [`${query} analysis`, `${query} comparison`],
            findingsCount: 0,
            status: 'pending',
          },
          {
            id: 'h3',
            topic: 'Future Outlook and Practical Applications',
            angle:
              'Emerging trends, challenges, and actionable implementations',
            queries: [`${query} trends`, `${query} challenges`],
            findingsCount: 0,
            status: 'pending',
          },
        ],
      };
    }
  }

  /**
   * Step 2: Execute multi-hop recursive research across hypotheses
   */
  async executeResearch(
    plan: DeepResearchPlan,
    llm: BaseLLM<any>,
    session: SessionManager,
    options: {
      maxDepth?: number;
      signal?: AbortSignal;
      researchBlockId?: string;
    } = {},
  ): Promise<{
    allFindings: DeepResearchFinding[];
    allSources: Array<{
      title: string;
      url: string;
      publishedDate?: string;
      scraperEngine?: string;
      searchEngine?: string;
    }>;
  }> {
    const maxDepth = Math.min(Math.max(options.maxDepth || 2, 1), 3);
    const allFindings: DeepResearchFinding[] = [];
    const visitedUrls = new Set<string>();
    const allSources: Array<{
      title: string;
      url: string;
      publishedDate?: string;
      scraperEngine?: string;
      searchEngine?: string;
    }> = [];

    const totalBranches = plan.hypotheses.length;

    for (let bIdx = 0; bIdx < plan.hypotheses.length; bIdx++) {
      throwIfAborted(options.signal);

      const hyp = plan.hypotheses[bIdx];
      hyp.status = 'in_progress';

      this.emitProgress(session, {
        stage: 'exploring',
        currentDepth: 1,
        maxDepth,
        activeTopic: hyp.topic,
        discoveredSourcesCount: allSources.length,
        completedBranches: bIdx,
        totalBranches,
      });

      const branchQueries = hyp.queries.slice(0, 2);
      this.pushResearchStep(session, options.researchBlockId, {
        id: crypto.randomUUID(),
        type: 'searching',
        searching: branchQueries,
      });

      // Hop 1: Primary queries
      const branchFindings: DeepResearchFinding[] = [];
      const hop1Chunks: Chunk[] = [];

      for (const q of branchQueries) {
        throwIfAborted(options.signal);

        try {
          const searchRes = await searchSearxng(q, {
            categories: ['general', 'science'],
          });

          for (const item of (searchRes.results || []).slice(0, 4)) {
            throwIfAborted(options.signal);
            if (!isSafeHttpUrl(item.url) || visitedUrls.has(item.url)) continue;
            visitedUrls.add(item.url);

            // Scrape full content or use search snippet
            let content = item.content || '';
            let scraperEngine = 'Search Snippet';
            try {
              const scraped = await Scraper.scrape(item.url, {
                minLength: 150,
                optimizationMode: 'deep',
              });
              if (scraped.content && scraped.content.length > 200) {
                content = scraped.content.substring(0, 3000);
              }
              if (scraped && scraped.extractor) {
                scraperEngine = getScraperEngineLabel(scraped.extractor);
              }
            } catch {
              // Fall back to search snippet
            }

            const searchEngine =
              (item as any).engine ||
              ((item as any).engines && (item as any).engines[0]) ||
              undefined;

            allSources.push({
              title: item.title,
              url: item.url,
              publishedDate: item.publishedDate,
              scraperEngine,
              searchEngine,
            });

            hop1Chunks.push({
              content: item.title,
              metadata: {
                title: item.title,
                url: item.url,
                publishedDate: item.publishedDate,
                scraperEngine,
                searchEngine,
              },
            });

            const finding: DeepResearchFinding = {
              title: item.title,
              url: item.url,
              content,
              sourceCategory: 'web',
              publishedDate: item.publishedDate,
              hopLevel: 1,
            };

            branchFindings.push(finding);
            allFindings.push(finding);
          }
        } catch (searchErr) {
          if (isAbortError(searchErr, options.signal)) {
            throw createAbortError();
          }
          console.warn(
            `[DeepResearch] Search error on query "${q}":`,
            searchErr,
          );
        }
      }

      if (hop1Chunks.length > 0) {
        this.pushResearchStep(session, options.researchBlockId, {
          id: crypto.randomUUID(),
          type: 'search_results',
          reading: hop1Chunks,
        });
      }

      // Hop 2: Gap Analysis & Refinement Query (if depth >= 2)
      if (
        maxDepth >= 2 &&
        branchFindings.length > 0 &&
        !options.signal?.aborted
      ) {
        this.emitProgress(session, {
          stage: 'analyzing_gaps',
          currentDepth: 2,
          maxDepth,
          activeTopic: hyp.topic,
          discoveredSourcesCount: allSources.length,
          completedBranches: bIdx,
          totalBranches,
        });

        try {
          const gapPrompt = `Based on the following collected snippets for "${hyp.topic} (${hyp.angle})", identify one critical unanswered question or nuance and produce ONE concise search query to investigate it.

Snippets:
${branchFindings.map((f) => f.title + ': ' + f.content.substring(0, 300)).join('\n\n')}

Return ONLY the refined query string, nothing else.`;

          const gapRes = await llm.generateText({
            messages: [
              {
                role: 'system',
                content:
                  'You are a research refinement assistant. Return only the single query string.',
              },
              { role: 'user', content: gapPrompt },
            ],
            signal: options.signal,
          });

          throwIfAborted(options.signal);

          const followUpQuery = stripThinkingTags(gapRes.content || '')
            .replace(/^["']+|["']+$/g, '')
            .split('\n')[0]
            .trim()
            .slice(0, MAX_QUERY_LENGTH);

          if (followUpQuery && followUpQuery.length > 4) {
            this.pushResearchStep(session, options.researchBlockId, {
              id: crypto.randomUUID(),
              type: 'searching',
              searching: [followUpQuery],
            });

            const hop2Res = await searchSearxng(followUpQuery, {
              categories: ['general'],
            });

            const hop2Chunks: Chunk[] = [];

            for (const item of (hop2Res.results || []).slice(0, 3)) {
              throwIfAborted(options.signal);
              if (!isSafeHttpUrl(item.url) || visitedUrls.has(item.url))
                continue;
              visitedUrls.add(item.url);

              const searchEngine =
                (item as any).engine ||
                ((item as any).engines && (item as any).engines[0]) ||
                undefined;

              allSources.push({
                title: item.title,
                url: item.url,
                publishedDate: item.publishedDate,
                scraperEngine: 'Search Snippet',
                searchEngine,
              });

              hop2Chunks.push({
                content: item.title,
                metadata: {
                  title: item.title,
                  url: item.url,
                  publishedDate: item.publishedDate,
                  scraperEngine: 'Search Snippet',
                  searchEngine,
                },
              });

              allFindings.push({
                title: item.title,
                url: item.url,
                content: item.content || '',
                sourceCategory: 'web_deep',
                publishedDate: item.publishedDate,
                hopLevel: 2,
              });
            }

            if (hop2Chunks.length > 0) {
              this.pushResearchStep(session, options.researchBlockId, {
                id: crypto.randomUUID(),
                type: 'search_results',
                reading: hop2Chunks,
              });
            }
          }
        } catch (gapErr) {
          if (isAbortError(gapErr, options.signal)) {
            throw createAbortError();
          }
          console.warn('[DeepResearch] Gap refinement skipped:', gapErr);
        }
      }

      hyp.status = 'completed';
      hyp.findingsCount = branchFindings.length;
    }

    return { allFindings, allSources };
  }

  /**
   * Step 3: Synthesize exhaustive multi-section publication-grade whitepaper
   */
  async synthesizeWhitepaper(
    query: string,
    plan: DeepResearchPlan,
    findings: DeepResearchFinding[],
    sources: Array<{ title: string; url: string; publishedDate?: string }>,
    llm: BaseLLM<any>,
    systemInstructions?: string,
    options: {
      signal?: AbortSignal;
      onChunk?: (fullTextSoFar: string, delta: string) => void;
      onReset?: () => void;
      onPromptBuilt?: (promptText: string) => void;
    } = {},
  ): Promise<string> {
    throwIfAborted(options.signal);

    const contextWindow = llm.getContextWindow?.();
    const maxEvidenceTokens = contextWindow
      ? Math.min(14000, Math.max(2000, Math.floor(contextWindow * 0.45)))
      : 14000;

    const buildEvidenceBlock = (
      items: DeepResearchFinding[],
      maxCharsPerItem: number,
      tokenBudget: number,
    ): string => {
      if (items.length === 0) {
        return 'No external web sources were retrieved for this inquiry.';
      }
      const chunks: string[] = [];
      let usedTokens = 0;

      for (
        let idx = 0;
        idx < Math.min(items.length, MAX_WHITEPAPER_FINDINGS);
        idx++
      ) {
        const f = items[idx];
        const entry = `[${idx + 1}] Title: ${f.title}\nURL: ${f.url}\nExcerpt:\n${(f.content || '').substring(0, maxCharsPerItem)}`;
        const entryTokens = getTokenCount(entry);
        if (usedTokens + entryTokens > tokenBudget && chunks.length > 0) {
          break;
        }
        chunks.push(entry);
        usedTokens += entryTokens;
      }

      return chunks.join('\n\n---\n\n');
    };

    const buildPrompts = (evidenceText: string) => {
      const hasEvidence = findings.length > 0;
      const synthesisPrompt = `You are a Distinguished Research Fellow. Synthesize a comprehensive, exhaustive, publication-grade Deep Research Whitepaper addressing the user's inquiry based on the collected multi-hop evidence below.

Original Topic: "${query}"
Executive Focus: "${plan.executiveFocus}"

Evidence Base:
${evidenceText}

Instructions:
1. Strict Language Matching: Write the ENTIRE report (including title, all headings, table headers, callouts, and references section label) strictly in the exact same language as the Original Topic above.
2. Produce an in-depth, structured report with Markdown headings:
   - # Title (Academic, informative, professional)
   - ## Executive Summary (High-level synthesis of key findings)
   - ## Background, Foundations & Context
   - ## In-Depth Analysis & Comparative Findings (Use markdown tables where appropriate)
   - ## Conflicting Perspectives, Trade-offs & Limitations
   - ## Strategic Outlook & Actionable Recommendations
   - ## References (List cited sources corresponding to [1], [2], etc.)
3. ${
        hasEvidence
          ? 'Cite sources accurately using bracket notation [1], [2] matching the indexes in the Evidence Base above. Never invent source numbers that do not exist.'
          : 'No external sources were retrieved; clearly disclose this limitation and do NOT fabricate numeric citations.'
      }
4. Provide rigorous, objective, and deeply informative analysis without artificial filler.
${getMermaidPromptRules('5. **Visual Diagrams (Mermaid)**:', '   ')}
${getCalloutPromptRules('6. **Callouts**:', '   ')}`;

      const systemMsg =
        systemInstructions && systemInstructions !== 'None'
          ? `${systemInstructions}\n\nYou are writing an exhaustive, publication-grade research whitepaper. Be thorough, detailed, and clear.`
          : 'You are writing an exhaustive, publication-grade research whitepaper. Be thorough, detailed, and clear.';

      return { systemMsg, synthesisPrompt };
    };

    let fullWhitepaper = '';
    let hasEmittedContent = false;

    interface SynthesisStreamResult {
      text: string;
      doneReason?: string;
      truncated: boolean;
      evalCount?: number;
      promptEvalCount?: number;
    }

    const runSynthesisStream = async (
      systemMsg: string,
      synthesisPrompt: string,
      existingPrefix = '',
    ): Promise<SynthesisStreamResult> => {
      if (!existingPrefix) {
        options.onPromptBuilt?.(`${systemMsg}\n${synthesisPrompt}`);
      }
      let fullText = existingPrefix;
      let addedText = '';
      let doneReason: string | undefined;
      let truncated = false;
      let evalCount: number | undefined;
      let promptEvalCount: number | undefined;

      // Buffer the start of a continuation briefly so any overlapping seam can be stripped cleanly
      let pendingOverlapBuffer = '';
      let overlapResolved = !existingPrefix;

      const stream = llm.streamText({
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: synthesisPrompt },
        ],
        signal: options.signal,
      });

      for await (const chunk of stream) {
        if (options.signal?.aborted) {
          throw createAbortError();
        }
        if (chunk.additionalInfo) {
          if (chunk.additionalInfo.doneReason !== undefined) {
            doneReason = chunk.additionalInfo.doneReason;
          }
          if (chunk.additionalInfo.truncated !== undefined) {
            truncated = Boolean(chunk.additionalInfo.truncated);
          }
          if (chunk.additionalInfo.evalCount !== undefined) {
            evalCount = chunk.additionalInfo.evalCount;
          }
          if (chunk.additionalInfo.promptEvalCount !== undefined) {
            promptEvalCount = chunk.additionalInfo.promptEvalCount;
          }
        }
        if (chunk.contentChunk) {
          hasEmittedContent = true;
          if (!overlapResolved) {
            pendingOverlapBuffer += chunk.contentChunk;
            if (pendingOverlapBuffer.length >= 200) {
              const cleaned = stripOverlapPrefix(
                existingPrefix,
                pendingOverlapBuffer,
              );
              overlapResolved = true;
              pendingOverlapBuffer = '';
              if (cleaned) {
                addedText += cleaned;
                fullText += cleaned;
                options.onChunk?.(fullText, cleaned);
              }
            }
          } else {
            addedText += chunk.contentChunk;
            fullText += chunk.contentChunk;
            options.onChunk?.(fullText, chunk.contentChunk);
          }
        }
      }

      if (!overlapResolved && pendingOverlapBuffer) {
        const cleaned = stripOverlapPrefix(
          existingPrefix,
          pendingOverlapBuffer,
        );
        if (cleaned) {
          addedText += cleaned;
          fullText += cleaned;
          options.onChunk?.(fullText, cleaned);
        }
      }

      throwIfAborted(options.signal);
      return {
        text: existingPrefix ? addedText : fullText,
        doneReason,
        truncated,
        evalCount,
        promptEvalCount,
      };
    };

    const primaryEvidence = buildEvidenceBlock(
      findings,
      1200,
      maxEvidenceTokens,
    );
    const { systemMsg, synthesisPrompt } = buildPrompts(primaryEvidence);
    let streamResult: SynthesisStreamResult;

    try {
      streamResult = await runSynthesisStream(systemMsg, synthesisPrompt);
      fullWhitepaper = streamResult.text;
    } catch (streamErr: any) {
      if (isAbortError(streamErr, options.signal)) {
        throw createAbortError();
      }

      if (
        (isContextOverflowError(streamErr) ||
          (isStreamTimeoutError(streamErr) && !hasEmittedContent)) &&
        findings.length > 0
      ) {
        console.warn(
          `[DeepResearch] Synthesis ${isStreamTimeoutError(streamErr) ? 'timed out' : 'exceeded context'}, retrying with truncated evidence...`,
        );
        options.onReset?.();
        const conciseEvidence = buildEvidenceBlock(
          findings.slice(0, 5),
          600,
          Math.min(maxEvidenceTokens, 3000),
        );
        const fallback = buildPrompts(conciseEvidence);
        streamResult = await runSynthesisStream(
          fallback.systemMsg,
          fallback.synthesisPrompt,
        );
        fullWhitepaper = streamResult.text;
      } else {
        throw streamErr;
      }
    }

    if (!fullWhitepaper.trim()) {
      throw new Error('Deep Research synthesis returned an empty response.');
    }

    let lastDoneReason = streamResult.doneReason;
    let lastEvalCount = streamResult.evalCount;
    let lastPromptEvalCount = streamResult.promptEvalCount;
    let isTruncated =
      streamResult.truncated ||
      lastDoneReason === 'length' ||
      lastDoneReason === 'premature_eof';
    let continuationsUsed = 0;

    while (
      isTruncated &&
      continuationsUsed < MAX_SYNTHESIS_CONTINUATIONS &&
      fullWhitepaper.trim().length > 200 &&
      !options.signal?.aborted
    ) {
      continuationsUsed++;
      console.warn(
        `[DeepResearch] Whitepaper synthesis truncated (done_reason=${lastDoneReason ?? 'unknown'}, eval_count=${lastEvalCount ?? 'unknown'}, chars=${fullWhitepaper.length}). Attempting continuation ${continuationsUsed}/${MAX_SYNTHESIS_CONTINUATIONS}...`,
      );

      const tailContext = fullWhitepaper.slice(-2000);
      const continuationPrompt = `Continue writing the research whitepaper on "${query}" seamlessly from the exact cut-off point below.

Rules:
- Match the exact same language as the existing text.
- Do NOT repeat, summarize, or rewrite anything already written.
- Resume immediately from the last character/sentence below and complete all remaining sections, including ## References if not yet written.
- Only cite source indices that were already established in the evidence base.
- If the excerpt ended inside an unclosed fenced code or \`\`\`mermaid block, continue the syntax directly and close it with \`\`\` without opening a duplicate fence; use \`\`\`mermaid blocks rather than ASCII-art diagrams for any new diagrams.

Last excerpt of the report so far:
"""
${tailContext}
"""`;

      try {
        const contResult = await runSynthesisStream(
          systemMsg,
          continuationPrompt,
          fullWhitepaper,
        );
        if (!contResult.text.trim()) {
          isTruncated = false;
          break;
        }
        fullWhitepaper += contResult.text;
        lastDoneReason = contResult.doneReason;
        if (contResult.evalCount !== undefined) {
          lastEvalCount = (lastEvalCount || 0) + contResult.evalCount;
        }
        if (contResult.promptEvalCount !== undefined) {
          lastPromptEvalCount = contResult.promptEvalCount;
        }
        isTruncated =
          contResult.truncated ||
          lastDoneReason === 'length' ||
          lastDoneReason === 'premature_eof';
      } catch (contErr) {
        if (isAbortError(contErr, options.signal)) {
          throw createAbortError();
        }
        console.warn(
          '[DeepResearch] Continuation attempt failed; preserving generated content so far:',
          contErr,
        );
        break;
      }
    }

    if (
      isTruncated &&
      (lastDoneReason === 'length' || lastDoneReason === 'premature_eof')
    ) {
      const truncationNote = `\n\n---\n\n> **Note:** Output generation ended early due to model output/stream limits (${lastDoneReason}). You can ask to continue the remaining sections.`;
      fullWhitepaper += truncationNote;
      options.onChunk?.(fullWhitepaper, truncationNote);
    }

    console.info(
      `[DeepResearch] Whitepaper synthesis finished (done_reason=${lastDoneReason ?? 'unknown'}, eval_count=${lastEvalCount ?? 'unknown'}, prompt_eval_count=${lastPromptEvalCount ?? 'unknown'}, continuations=${continuationsUsed}, chars=${fullWhitepaper.length}).`,
    );

    return fullWhitepaper;
  }

  /**
   * Complete Deep Research execution loop
   */
  async runDeepResearch(
    query: string,
    llm: BaseLLM<any>,
    session: SessionManager,
    options: DeepResearchRunOptions = {},
  ): Promise<DeepResearchResult> {
    const startTime = Date.now();
    throwIfAborted(options.signal);

    const researchBlockId = crypto.randomUUID();
    session.emitBlock({
      id: researchBlockId,
      type: 'research',
      data: {
        subSteps: [],
      },
    });

    this.emitProgress(session, {
      stage: 'planning',
      currentDepth: 0,
      maxDepth: options.maxDepth || 2,
      discoveredSourcesCount: 0,
      completedBranches: 0,
      totalBranches: 3,
    });

    const plan = await this.formulatePlan(
      query,
      llm,
      options.systemInstructions,
      options.signal,
    );

    this.pushResearchStep(session, researchBlockId, {
      id: crypto.randomUUID(),
      type: 'reasoning',
      reasoning: `${plan.executiveFocus}\n• ${plan.hypotheses.map((h) => h.topic).join('\n• ')}`,
    });

    const { allFindings, allSources } = await this.executeResearch(
      plan,
      llm,
      session,
      {
        maxDepth: options.maxDepth,
        signal: options.signal,
        researchBlockId,
      },
    );

    throwIfAborted(options.signal);

    options.onSourcesReady?.(allSources);

    this.emitProgress(session, {
      stage: 'synthesizing',
      currentDepth: options.maxDepth || 2,
      maxDepth: options.maxDepth || 2,
      discoveredSourcesCount: allSources.length,
      completedBranches: plan.hypotheses.length,
      totalBranches: plan.hypotheses.length,
    });

    let capturedPromptText = '';
    const whitepaper = await this.synthesizeWhitepaper(
      query,
      plan,
      allFindings,
      allSources,
      llm,
      options.systemInstructions,
      {
        signal: options.signal,
        onChunk: options.onWhitepaperChunk,
        onReset: options.onWhitepaperReset,
        onPromptBuilt: (promptText) => {
          capturedPromptText = promptText;
        },
      },
    );

    this.emitProgress(session, {
      stage: 'completed',
      currentDepth: options.maxDepth || 2,
      maxDepth: options.maxDepth || 2,
      discoveredSourcesCount: allSources.length,
      completedBranches: plan.hypotheses.length,
      totalBranches: plan.hypotheses.length,
    });

    return {
      whitepaper,
      sources: allSources,
      plan,
      totalSourcesExplored: allSources.length,
      durationMs: Date.now() - startTime,
      promptText: capturedPromptText,
    };
  }

  private emitProgress(
    session: SessionManager,
    progress: DeepResearchProgress,
  ) {
    session.emit('data', {
      type: 'deepResearchProgress',
      data: progress,
    });
  }
}

export const deepResearchEngine = new DeepResearchEngine();
export default deepResearchEngine;
