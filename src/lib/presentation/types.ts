export type SlideLayout =
  | 'hero'
  | 'split'
  | 'two-column'
  | 'kpi'
  | 'timeline'
  | 'table'
  | 'diagram'
  | 'closing'
  | 'content';

export type SlideVisualType =
  | 'hero'
  | 'chart'
  | 'metrics'
  | 'table'
  | 'process'
  | 'cards'
  | 'comparison'
  | 'mermaid'
  | 'bullet_summary';

export interface GroundedDataPoint {
  label: string;
  value: number;
  sourceIndex?: number;
  exactQuote?: string;
  unit?: string;
  color?: string;
}

export interface GroundedChartSeries {
  name: string;
  color?: string;
  data: GroundedDataPoint[];
}

export interface GroundedChartData {
  type: 'bar' | 'line' | 'pie' | 'doughnut';
  title?: string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  unit?: string;
  series: GroundedChartSeries[];
  sourceCitations?: number[];
  verifiedFromSearch?: boolean;
}

export interface MetricItem {
  label: string;
  value: string;
  delta?: string;
  detail?: string;
  sourceIndex?: number;
}

export interface ComparisonColumn {
  title: string;
  badge?: string;
  items: string[];
}

export interface VisualBlockData {
  type:
    | 'vector_infographic'
    | 'process_flow'
    | 'metric_card'
    | 'kpi_grid'
    | 'cards'
    | 'comparison'
    | 'public_domain_image';
  title: string;
  badge?: string;
  icon?: string;
  description?: string;
  steps?: Array<{ label: string; desc: string; meta?: string }>;
  cards?: Array<{
    title: string;
    description?: string;
    impact?: string;
    icon?: string;
  }>;
  metrics?: MetricItem[];
  columns?: ComparisonColumn[];
  licenseInfo?: {
    license: string;
    author?: string;
    sourceUrl?: string;
  };
}

export interface ParsedSlide {
  id: number;
  rawContent: string;
  title: string;
  subtitle?: string;
  layout: SlideLayout;
  bodyMarkdown: string;
  charts: GroundedChartData[];
  visuals: VisualBlockData[];
  mermaidDiagrams: string[];
  speakerNotes: string;
  citations: number[];
}

export type PresentationProgressPhase =
  | 'clarifying'
  | 'planning'
  | 'researching'
  | 'synthesizing_facts'
  | 'generating_slides'
  | 'validating'
  | 'editing_slide';

export interface PresentationProgressEvent {
  phase: PresentationProgressPhase;
  current?: number;
  total?: number;
  detail?: string;
}
