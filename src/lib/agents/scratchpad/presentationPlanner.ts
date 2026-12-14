import z from 'zod';
import { presentationPlannerPrompt } from '@/lib/prompts/scratchpad/presentationPlanner';
import BaseLLM from '@/lib/models/base/llm';
import { recordLlmMetric } from '@/lib/stats/tracker';
import { parseAndValidateObject } from '@/lib/utils/jsonParser';
import type { SlideLayout, SlideVisualType } from '@/lib/presentation/types';

export interface PlannedSlide {
  slideNumber: number;
  title: string;
  goal: string;
  keyTakeaway?: string;
  layout?: SlideLayout;
  visualType: SlideVisualType;
  visualDescription: string;
  keyPoints: string[];
}

export interface PresentationPlanResult {
  summary: string;
  slides: PlannedSlide[];
  researchQueries: string[];
}

export interface PresentationPlannerInput {
  topic: string;
  targetAudience?: string;
  slideCount?: number;
  theme?: string;
  researchIntensity?: 'speed' | 'balanced' | 'quality';
  clarifications?: Array<{ question: string; answer: string }>;
  existingPlan?: PresentationPlanResult;
  revisionRequest?: string;
  llm: BaseLLM<any>;
  providerId?: string;
  modelKey?: string;
}

const slideLayoutEnum = z.enum([
  'hero',
  'split',
  'two-column',
  'kpi',
  'timeline',
  'table',
  'diagram',
  'closing',
  'content',
]);

const slideVisualTypeEnum = z.enum([
  'hero',
  'chart',
  'metrics',
  'table',
  'process',
  'cards',
  'comparison',
  'mermaid',
  'bullet_summary',
]);

const slideSchema = z.object({
  slideNumber: z.number().describe('1-indexed slide number.'),
  title: z.string().describe('Action-oriented slide title.'),
  goal: z
    .string()
    .describe('Primary takeaway or decision goal for this slide.'),
  keyTakeaway: z
    .string()
    .optional()
    .describe('One concise synthesis sentence summarizing the core claim.'),
  layout: slideLayoutEnum
    .optional()
    .describe('16:9 canvas layout for this slide.'),
  visualType: slideVisualTypeEnum,
  visualDescription: z
    .string()
    .describe('Description of the visual element or chart.'),
  keyPoints: z
    .array(z.string())
    .describe('Concrete bullet arguments or data points.'),
});

const schema = z.object({
  summary: z.string().describe('Executive summary of the presentation plan.'),
  slides: z.array(slideSchema).describe('List of planned slides.'),
  researchQueries: z
    .array(z.string())
    .describe('Targeted, factual web search queries for Deep Research.'),
});

function inferDefaultLayout(
  visualType: SlideVisualType,
  index: number,
  total: number,
): SlideLayout {
  if (index === 0 || visualType === 'hero') return 'hero';
  if (index === total - 1 && total >= 3) return 'closing';
  switch (visualType) {
    case 'metrics':
      return 'kpi';
    case 'process':
      return 'timeline';
    case 'comparison':
      return 'two-column';
    case 'table':
      return 'table';
    case 'mermaid':
      return 'diagram';
    case 'chart':
    case 'cards':
      return 'split';
    default:
      return 'content';
  }
}

function getQueryTargetCount(
  intensity?: 'speed' | 'balanced' | 'quality',
): number {
  if (intensity === 'speed') return 2;
  if (intensity === 'quality') return 6;
  return 4;
}

function normalizePlannedSlides(
  rawSlides: PlannedSlide[],
  targetCount: number,
  topic: string,
  allowDynamicCount: boolean,
): PlannedSlide[] {
  const sanitized = (rawSlides || []).map((s, idx) => ({
    slideNumber: idx + 1,
    title: (s.title || '').trim() || `${topic} — Part ${idx + 1}`,
    goal: (s.goal || '').trim() || 'Clarify key mechanisms and impact',
    keyTakeaway: s.keyTakeaway?.trim() || undefined,
    layout: s.layout,
    visualType: s.visualType || 'bullet_summary',
    visualDescription:
      (s.visualDescription || '').trim() || 'Structured visual summary',
    keyPoints: Array.isArray(s.keyPoints)
      ? s.keyPoints
          .map((k) => String(k).trim())
          .filter(Boolean)
          .slice(0, 4)
      : [],
  }));

  let adjusted = sanitized;

  if (!allowDynamicCount && targetCount >= 3) {
    if (adjusted.length > targetCount) {
      const head = adjusted.slice(0, targetCount - 1);
      const closing = adjusted[adjusted.length - 1];
      adjusted = [...head, closing];
    } else if (adjusted.length < targetCount && adjusted.length > 0) {
      const closing = adjusted.length >= 2 ? adjusted.pop()! : null;
      const rotation: Array<{
        visualType: SlideVisualType;
        layout: SlideLayout;
        desc: string;
      }> = [
        {
          visualType: 'chart',
          layout: 'split',
          desc: 'Quantitative comparison from verified sources',
        },
        {
          visualType: 'mermaid',
          layout: 'diagram',
          desc: 'System architecture and interaction flow',
        },
        {
          visualType: 'table',
          layout: 'table',
          desc: 'Structured feature and trade-off matrix',
        },
        {
          visualType: 'metrics',
          layout: 'kpi',
          desc: 'Key performance and impact indicators',
        },
        {
          visualType: 'process',
          layout: 'timeline',
          desc: 'Step-by-step execution workflow',
        },
      ];
      let step = 0;
      const targetBeforeClosing = closing ? targetCount - 1 : targetCount;
      while (adjusted.length < targetBeforeClosing) {
        const template = rotation[step % rotation.length];
        adjusted.push({
          slideNumber: adjusted.length + 1,
          title: `${topic}: Key Dimension ${adjusted.length}`,
          goal: `Examine ${template.desc.toLowerCase()} for ${topic}`,
          keyTakeaway: `Evidence-backed analysis of ${topic}`,
          layout: template.layout,
          visualType: template.visualType,
          visualDescription: template.desc,
          keyPoints: [
            `Core mechanism and operational impact in ${topic}`,
            'Measurable trade-offs and constraints observed in practice',
          ],
        });
        step++;
      }
      if (closing) {
        adjusted.push(closing);
      }
    }
  }

  const finalTotal = adjusted.length;
  const diversifyPalette: Array<{
    layout: SlideLayout;
    visualType: SlideVisualType;
  }> = [
    { layout: 'split', visualType: 'chart' },
    { layout: 'table', visualType: 'table' },
    { layout: 'diagram', visualType: 'mermaid' },
    { layout: 'two-column', visualType: 'comparison' },
    { layout: 'timeline', visualType: 'process' },
    { layout: 'kpi', visualType: 'metrics' },
    { layout: 'split', visualType: 'cards' },
  ];

  const mapped = adjusted.map((s, idx) => ({
    ...s,
    slideNumber: idx + 1,
    layout:
      idx === 0
        ? ('hero' as SlideLayout)
        : idx === finalTotal - 1 && finalTotal >= 3
          ? ('closing' as SlideLayout)
          : s.layout || inferDefaultLayout(s.visualType, idx, finalTotal),
    visualType: idx === 0 ? ('hero' as SlideVisualType) : s.visualType,
  }));

  // Prevent two consecutive middle slides from repeating identical layout or visualType
  for (let i = 1; i < mapped.length - 1; i++) {
    const prev = mapped[i - 1];
    const curr = mapped[i];
    if (curr.layout === prev.layout || curr.visualType === prev.visualType) {
      const nextAlt = diversifyPalette.find(
        (alt) =>
          alt.layout !== prev.layout &&
          alt.visualType !== prev.visualType &&
          (i + 1 >= mapped.length - 1 || alt.layout !== mapped[i + 1].layout),
      );
      if (nextAlt) {
        curr.layout = nextAlt.layout;
        curr.visualType = nextAlt.visualType;
      }
    }
  }

  return mapped;
}

export const generatePresentationPlan = async (
  input: PresentationPlannerInput,
): Promise<PresentationPlanResult> => {
  const startTime = performance.now();

  const formattedClarifications = (input.clarifications || [])
    .map((c, i) => `Q${i + 1}: ${c.question}\nA${i + 1}: ${c.answer}`)
    .join('\n\n');

  const targetCount = Math.max(3, Math.min(20, input.slideCount || 8));
  const queryTarget = getQueryTargetCount(input.researchIntensity);
  const isRevision = Boolean(input.existingPlan && input.revisionRequest);

  const userContext = isRevision
    ? `
MODE: PLAN REVISION
TOPIC: "${input.topic}"
TARGET AUDIENCE: "${input.targetAudience || 'General / Accessible'}"
CURRENT SLIDE COUNT: ${input.existingPlan?.slides?.length || targetCount}
VISUAL THEME: "${input.theme || 'Dark Modern'}"
RESEARCH INTENSITY: "${input.researchIntensity || 'balanced'}" (aim for ${queryTarget} research queries)

EXISTING PLAN TO REVISE:
${JSON.stringify(input.existingPlan, null, 2)}

USER REVISION REQUEST:
"${input.revisionRequest}"

INSTRUCTION:
Apply the user's revision request surgically to the existing plan. Keep unaffected slides intact, preserve the exact slide count unless the user explicitly asked to add or remove slides, and return the complete updated JSON plan.
`.trim()
    : `
MODE: NEW PRESENTATION PLAN
TOPIC: "${input.topic}"
TARGET AUDIENCE: "${input.targetAudience || 'General / Accessible'}"
DESIRED SLIDE COUNT: ${targetCount} (CRITICAL: You MUST create an outline with EXACTLY ${targetCount} slides in the slides array, with slideNumber 1 to ${targetCount})
VISUAL THEME: "${input.theme || 'Dark Modern'}"
RESEARCH INTENSITY: "${input.researchIntensity || 'balanced'}" (generate ${queryTarget} targeted factual search queries)

USER CLARIFICATIONS & REQUIREMENTS:
${formattedClarifications || '(No additional questions - general plan)'}
`.trim();

  try {
    let output: z.infer<typeof schema>;

    try {
      output = await input.llm.generateObject<typeof schema>({
        messages: [
          {
            role: 'system',
            content: presentationPlannerPrompt,
          },
          {
            role: 'user',
            content: userContext,
          },
        ],
        schema,
      });
    } catch (primaryErr: any) {
      console.warn(
        '[PresentationPlanner] generateObject failed, retrying via text+jsonrepair:',
        primaryErr?.message,
      );
      const fallbackText = await input.llm.generateText({
        messages: [
          {
            role: 'system',
            content: `${presentationPlannerPrompt}\n\nRespond ONLY with valid raw JSON matching the schema. Do not wrap in markdown or prose.`,
          },
          {
            role: 'user',
            content: userContext,
          },
        ],
        options: {
          maxTokens: 4096,
        },
      });
      output = parseAndValidateObject<z.infer<typeof schema>>(
        fallbackText.content,
        schema,
        'PresentationPlanner',
      );
    }

    const durationMs = Math.round(performance.now() - startTime);

    await recordLlmMetric({
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: input.revisionRequest || input.topic,
      step: 'presentation_planner',
      promptText: userContext,
      completionText: JSON.stringify(output),
      durationMs,
      status: 'success',
    });

    const normalizedSlides = normalizePlannedSlides(
      output.slides || [],
      targetCount,
      input.topic,
      isRevision,
    );

    const queries = Array.isArray(output.researchQueries)
      ? output.researchQueries
          .map((q) => String(q).trim())
          .filter(Boolean)
          .slice(0, queryTarget)
      : [input.topic];

    return {
      summary: output.summary || `Presentation plan: ${input.topic}`,
      slides: normalizedSlides,
      researchQueries: queries.length > 0 ? queries : [input.topic],
    };
  } catch (err: any) {
    const durationMs = Math.round(performance.now() - startTime);
    console.error('[PresentationPlanner] Plan generation error:', err);

    await recordLlmMetric({
      providerId: input.providerId || 'default',
      modelKey: input.modelKey || 'default',
      query: input.revisionRequest || input.topic,
      step: 'presentation_planner',
      promptText: userContext,
      durationMs,
      status: 'error',
      errorMessage: err?.message || 'Error generating presentation plan',
    });

    if (isRevision && input.existingPlan) {
      return input.existingPlan;
    }

    // Domain-aware structured fallback if both object & text calls fail
    const fallbackSlides = normalizePlannedSlides(
      [
        {
          slideNumber: 1,
          title: input.topic,
          goal: 'Frame the scope and core thesis of the presentation',
          layout: 'hero',
          visualType: 'hero',
          visualDescription: 'Hero title cover with key focus pillars',
          keyPoints: [
            `Core scope: ${input.topic}`,
            `Tailored for ${input.targetAudience || 'general audience'}`,
          ],
        },
        {
          slideNumber: 2,
          title: `${input.topic}: Key Drivers & Quantitative Context`,
          goal: 'Establish the baseline metrics and problem space',
          layout: 'kpi',
          visualType: 'metrics',
          visualDescription: 'KPI grid summarizing key baseline figures',
          keyPoints: [
            'Primary drivers motivating adoption and change',
            'Baseline metrics and measurable constraints',
          ],
        },
      ],
      targetCount,
      input.topic,
      false,
    );

    return {
      summary: `Presentation plan: ${input.topic} (${fallbackSlides.length} slides)`,
      slides: fallbackSlides,
      researchQueries: [
        input.topic,
        `${input.topic} benchmarks statistics`,
      ].slice(0, queryTarget),
    };
  }
};
