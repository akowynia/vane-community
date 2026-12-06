import z from 'zod';
import BaseLLM from '../../models/base/llm';
import BaseEmbedding from '@/lib/models/base/embedding';
import SessionManager from '@/lib/session';
import {
  ArtifactKind,
  ArtifactMode,
  ArtifactTone,
  ChatTurnMessage,
  Chunk,
  DocxStyleConfig,
} from '@/lib/types';

export type SearchSources = 'web' | 'discussions' | 'academic';

export type SearchAgentConfig = {
  sources: SearchSources[];
  fileIds: string[];
  llm: BaseLLM<any>;
  embedding: BaseEmbedding<any>;
  mode: 'speed' | 'balanced' | 'quality' | 'deep' | 'presentation';
  systemInstructions: string;
  providerId?: string;
  modelKey?: string;
  qualityModeTokenLimit?: number;
};

export type ArtifactChatOptions = {
  targetArtifactId?: string | null;
  mode?: ArtifactMode | null;
  kind?: ArtifactKind | null;
  targetFormat?: string | null;
  tone?: ArtifactTone | null;
  documentConfig?: DocxStyleConfig | null;
  clarificationPolicy?: 'auto' | 'always' | 'never';
  skipClarification?: boolean;
  clarificationResponse?: {
    question?: string;
    selectedOption?: string;
    customText?: string;
  };
};

export type SearchAgentInput = {
  chatHistory: ChatTurnMessage[];
  followUp: string;
  config: SearchAgentConfig;
  chatId: string;
  messageId: string;
  signal?: AbortSignal;
  apiKeyId?: string;
  userId?: string;
  source?: string;
  artifactsEnabled?: boolean;
  artifactOptions?: ArtifactChatOptions;
};

export type WidgetInput = {
  chatHistory: ChatTurnMessage[];
  followUp: string;
  classification: ClassifierOutput;
  llm: BaseLLM<any>;
};

export type Widget = {
  type: string;
  shouldExecute: (classification: ClassifierOutput) => boolean;
  execute: (input: WidgetInput) => Promise<WidgetOutput | void>;
};

export type WidgetOutput = {
  type: string;
  llmContext: string;
  data: any;
};

export type ClassifierInput = {
  llm: BaseLLM<any>;
  enabledSources: SearchSources[];
  query: string;
  chatHistory: ChatTurnMessage[];
  providerId?: string;
  modelKey?: string;
};

export type ClassifierOutput = {
  classification: {
    skipSearch: boolean;
    personalSearch: boolean;
    academicSearch: boolean;
    discussionSearch: boolean;
    showWeatherWidget: boolean;
    showStockWidget: boolean;
    showCalculationWidget: boolean;
  };
  standaloneFollowUp: string;
};

export type AdditionalConfig = {
  llm: BaseLLM<any>;
  embedding: BaseEmbedding<any>;
  session: SessionManager;
};

export type ResearcherInput = {
  chatHistory: ChatTurnMessage[];
  followUp: string;
  classification: ClassifierOutput;
  config: SearchAgentConfig;
  signal?: AbortSignal;
};

export type ResearcherOutput = {
  findings: ActionOutput[];
  searchFindings: Chunk[];
  isTokenLimitReached?: boolean;
};

export type SearchActionOutput = {
  type: 'search_results';
  results: Chunk[];
};

export type DoneActionOutput = {
  type: 'done';
};

export type ReasoningResearchAction = {
  type: 'reasoning';
  reasoning: string;
};

export type ActionOutput =
  | SearchActionOutput
  | DoneActionOutput
  | ReasoningResearchAction;

export interface ResearchAction<
  TSchema extends z.ZodObject<any> = z.ZodObject<any>,
> {
  name: string;
  schema: z.ZodObject<any>;
  getToolDescription: (config: { mode: SearchAgentConfig['mode'] }) => string;
  getDescription: (config: { mode: SearchAgentConfig['mode'] }) => string;
  enabled: (config: {
    classification: ClassifierOutput;
    fileIds: string[];
    mode: SearchAgentConfig['mode'];
    sources: SearchSources[];
  }) => boolean;
  execute: (
    params: z.infer<TSchema>,
    additionalConfig: AdditionalConfig & {
      researchBlockId: string;
      fileIds: string[];
      mode: SearchAgentConfig['mode'];
      classification?: ClassifierOutput;
      query?: string;
      tokenTracker?: {
        addTokens: (count: number) => void;
        getUsedTokens: () => number;
        isLimitExceeded: () => boolean;
      };
    },
  ) => Promise<ActionOutput>;
}
