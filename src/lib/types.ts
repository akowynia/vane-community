import { ToolCall } from './models/types';

export type SystemMessage = {
  role: 'system';
  content: string;
};

export type AssistantMessage = {
  role: 'assistant';
  content: string | null;
  tool_calls?: ToolCall[];
};

export type UserMessage = {
  role: 'user';
  content: string;
};

export type ToolMessage = {
  role: 'tool';
  id: string;
  name: string;
  content: string;
};

export type ChatTurnMessage = UserMessage | AssistantMessage;

export type Message =
  | UserMessage
  | AssistantMessage
  | SystemMessage
  | ToolMessage;

export type Chunk = {
  content: string;
  metadata: Record<string, any>;
};

export type TextBlock = {
  id: string;
  type: 'text';
  data: string;
};

export type SourceBlock = {
  id: string;
  type: 'source';
  data: Chunk[];
};

export type SuggestionBlock = {
  id: string;
  type: 'suggestion';
  data: string[];
};

export type WidgetBlock = {
  id: string;
  type: 'widget';
  data: {
    widgetType: string;
    params: Record<string, any>;
  };
};

export type ReasoningResearchBlock = {
  id: string;
  type: 'reasoning';
  reasoning: string;
};

export type SearchingResearchBlock = {
  id: string;
  type: 'searching';
  searching: string[];
};

export type SearchResultsResearchBlock = {
  id: string;
  type: 'search_results';
  reading: Chunk[];
};

export type ReadingResearchBlock = {
  id: string;
  type: 'reading';
  reading: Chunk[];
};

export type UploadSearchingResearchBlock = {
  id: string;
  type: 'upload_searching';
  queries: string[];
};

export type UploadSearchResultsResearchBlock = {
  id: string;
  type: 'upload_search_results';
  results: Chunk[];
};

export type SearchWarningResearchBlock = {
  id: string;
  type: 'search_warning';
  warningType:
    | 'captcha'
    | 'rate_limit'
    | 'blocked'
    | 'error'
    | 'no_results'
    | 'token_limit_reached';
  engines: string[];
  message?: string;
};

export type ResearchBlockSubStep =
  | ReasoningResearchBlock
  | SearchingResearchBlock
  | SearchResultsResearchBlock
  | ReadingResearchBlock
  | UploadSearchingResearchBlock
  | UploadSearchResultsResearchBlock
  | SearchWarningResearchBlock;

export type ResearchBlock = {
  id: string;
  type: 'research';
  data: {
    subSteps: ResearchBlockSubStep[];
  };
};

export type MetricsBlock = {
  id: string;
  type: 'metrics';
  data: {
    modelKey: string;
    providerId: string;
    durationMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
};

export type FlashcardStyle = 'basic' | 'cloze' | 'definitions' | 'mixed';

export type FlashcardScope = 'all' | 'last' | 'single';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  tags: string[];
}

export interface FlashcardSetData {
  id: string;
  deckName: string;
  style: FlashcardStyle;
  focusAreas: string[];
  customInstructions?: string;
  language?: string;
  scope: FlashcardScope;
  sourceMessageId?: string;
  cards: FlashcardItem[];
  createdAt: string;
  updatedAt: string;
  modelKey?: string;
  providerId?: string;
}

export type FlashcardBlock = {
  id: string;
  type: 'flashcards';
  data: FlashcardSetData;
};

export type ArtifactKind =
  | 'note'
  | 'docx'
  | 'code'
  | 'diagram'
  | 'table'
  | 'spreadsheet'
  | 'presentation'
  | 'pdf'
  | 'html'
  | 'data';

export type ArtifactMode =
  | 'general'
  | 'report'
  | 'statement'
  | 'specification'
  | 'protocol'
  | 'proposal'
  | 'audit'
  | 'academic'
  | 'spreadsheet'
  | 'presentation'
  | 'code';

export type ArtifactTone =
  | 'formal'
  | 'executive'
  | 'technical'
  | 'academic'
  | 'concise';

export type ArtifactDocumentTheme =
  | 'vane'
  | 'corporate'
  | 'academic'
  | 'minimal';

export type ArtifactSlideTheme =
  | 'dark-modern'
  | 'minimal-light'
  | 'cyber-tech'
  | 'business-emerald'
  | 'warm-gold';

export type ArtifactExportFormat =
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'pdf'
  | 'html'
  | 'md'
  | 'txt'
  | 'csv'
  | 'tsv'
  | 'json'
  | 'yaml'
  | 'xml'
  | 'svg'
  | 'mmd'
  | 'code';

export interface DocxStyleConfig {
  pageSize?: 'A4' | 'LETTER';
  includeSources?: boolean;
  includeMetadata?: boolean;
  subtitle?: string;
  theme?: ArtifactDocumentTheme;
  tone?: ArtifactTone;
  includeCover?: boolean;
  includeToc?: boolean;
  includePageNumbers?: boolean;
  author?: string;
  organization?: string;
  documentNumber?: string;
  reportingPeriod?: string;
  slideTheme?: ArtifactSlideTheme;
}

export interface ChatArtifactRecord {
  id: string;
  chatId: string;
  userId?: string | null;
  title: string;
  slug: string;
  kind: ArtifactKind;
  mode?: ArtifactMode;
  targetFormat?: string | null;
  language?: string | null;
  mimeType: string;
  content: string;
  docxStyleConfig?: DocxStyleConfig;
  currentVersion: number;
  sourceMessageId?: string | null;
  sources?: any[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatArtifactVersionRecord {
  id: string;
  artifactId: string;
  versionNumber: number;
  title: string;
  content: string;
  kind: ArtifactKind;
  mode?: ArtifactMode;
  summary?: string | null;
  prompt?: string | null;
  author: 'ai' | 'user';
  createdAt: string;
}

export interface ArtifactEventData {
  artifactId: string;
  title: string;
  kind: ArtifactKind;
  mode?: ArtifactMode;
  targetFormat?: string | null;
  action: 'created' | 'updated';
  versionNumber: number;
  summary?: string;
  addedLines?: number;
  removedLines?: number;
}

export type ArtifactEventBlock = {
  id: string;
  type: 'artifact_event';
  data: ArtifactEventData;
};

export interface ChatClarificationData {
  id: string;
  question: string;
  options: string[];
  status: 'pending' | 'answered' | 'skipped';
  selectedOption?: string | null;
  customText?: string | null;
  originalQuery?: string;
  targetArtifactId?: string | null;
  targetKind?: ArtifactKind | null;
  targetMode?: ArtifactMode | null;
  targetFormat?: string | null;
}

export type ClarificationBlock = {
  id: string;
  type: 'clarification';
  data: ChatClarificationData;
};

export type Block =
  | TextBlock
  | SourceBlock
  | SuggestionBlock
  | WidgetBlock
  | ResearchBlock
  | MetricsBlock
  | FlashcardBlock
  | ArtifactEventBlock
  | ClarificationBlock;
