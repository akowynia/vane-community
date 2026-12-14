import {
  ArtifactDocumentTheme,
  ArtifactKind,
  ArtifactMode,
  ArtifactTone,
} from '@/lib/types';

export interface ArtifactModeConfig {
  id: ArtifactMode;
  labelKey: string;
  descKey: string;
  label: string;
  description: string;
  defaultKind: ArtifactKind;
  defaultFormat: string;
  defaultTone: ArtifactTone;
  defaultTheme: ArtifactDocumentTheme;
  recommendedFormats: string[];
  requiredSections: string[];
  systemBlueprint: string;
  clarificationHints: string;
  starterTemplate: (title: string) => string;
}

export interface QuickTransformConfig {
  id: string;
  labelKey: string;
  fallbackLabel: string;
  targetMode?: ArtifactMode;
  targetKind?: ArtifactKind;
  instruction: string;
}

export const ARTIFACT_MODES: ArtifactModeConfig[] = [
  {
    id: 'general',
    labelKey: 'artifacts.modeGeneral',
    descKey: 'artifacts.modeGeneralDesc',
    label: 'General Document',
    description: 'Flexible Markdown note or document tailored to the prompt.',
    defaultKind: 'note',
    defaultFormat: 'md',
    defaultTone: 'concise',
    defaultTheme: 'vane',
    recommendedFormats: ['md', 'docx', 'pdf', 'html', 'txt'],
    requiredSections: ['Overview', 'Details', 'Summary'],
    systemBlueprint:
      'Structure the document cleanly with logical headings (#, ##, ###), concise paragraphs, bullet lists, and summary tables where helpful.',
    clarificationHints:
      'Clarify target format, depth, or audience only if genuinely ambiguous.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## Overview\n\n## Key Details\n\n## Summary\n`,
  },
  {
    id: 'report',
    labelKey: 'artifacts.modeReport',
    descKey: 'artifacts.modeReportDesc',
    label: 'Analytical Report',
    description:
      'Executive summary, methodology, data analysis, tables, and recommendations.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'executive',
    defaultTheme: 'corporate',
    recommendedFormats: ['docx', 'pdf', 'html', 'md', 'xlsx', 'pptx'],
    requiredSections: [
      'Executive Summary',
      'Context & Objectives',
      'Methodology & Scope',
      'Findings & Data Analysis',
      'Conclusions & Recommendations',
    ],
    systemBlueprint:
      'Author an executive-grade Analytical Report. Include: 1) Executive Summary with headline takeaways, 2) Context & Objectives, 3) Methodology & Scope, 4) Detailed Findings & Data Analysis backed by GFM comparison/metrics tables and citations [1], [2] when available, 5) Risks/Limitations, and 6) Actionable Recommendations prioritized by impact.',
    clarificationHints:
      'When unspecified for a broad report, ask about target audience (executive vs technical), analytical focus/KPIs, or desired depth.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Executive Summary\n\n## 2. Context & Objectives\n\n## 3. Methodology & Scope\n\n## 4. Findings & Data Analysis\n\n| Metric | Current | Benchmark | Notes |\n| :--- | :--- | :--- | :--- |\n| KPI 1 | — | — | — |\n\n## 5. Conclusions & Recommendations\n\n- **Recommendation 1**: ...\n`,
  },
  {
    id: 'statement',
    labelKey: 'artifacts.modeStatement',
    descKey: 'artifacts.modeStatementDesc',
    label: 'Formal Statement',
    description:
      'Official periodic report with metadata, KPI fulfillment, variance, and sign-off.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'formal',
    defaultTheme: 'corporate',
    recommendedFormats: ['docx', 'pdf', 'html', 'md', 'xlsx'],
    requiredSections: [
      'Document Identification & Period',
      'Purpose & Scope',
      'Task & KPI Fulfillment',
      'Variance, Incidents & Risk Analysis',
      'Final Conclusions & Sign-off',
    ],
    systemBlueprint:
      'Author a Formal Periodic Statement / Activity Report. Begin with a crisp metadata summary table (Subject, Reporting Period, Prepared By / Unit, Status), followed by numbered formal sections: 1. Purpose & Legal/Operational Scope, 2. Execution of Planned Tasks & KPIs (with a structured Status/Target/Actual/Variance table), 3. Deviations, Incidents & Mitigations, 4. Resource Utilization / Financial Summary (where applicable), and 5. Final Conclusions, Next-Period Priorities & Formal Approval / Sign-off Block.',
    clarificationHints:
      'For formal statements, clarify the reporting period, target recipient/authority, and whether KPI/budget tables or incident sections should be emphasized.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Document Identification\n\n| Field | Value |\n| :--- | :--- |\n| **Document Type** | Formal Statement |\n| **Reporting Period** | — |\n| **Prepared By** | — |\n| **Status** | Draft |\n\n## 2. Purpose & Scope\n\n## 3. Task & KPI Fulfillment\n\n| Objective / Task | Target | Actual | Status |\n| :--- | :--- | :--- | :--- |\n| Task 1 | — | — | Completed |\n\n## 4. Variance & Risk Analysis\n\n## 5. Conclusions & Sign-off\n\n- **Prepared by**: ____________________\n- **Approved by**: ____________________\n`,
  },
  {
    id: 'specification',
    labelKey: 'artifacts.modeSpecification',
    descKey: 'artifacts.modeSpecificationDesc',
    label: 'Technical Specification / RFC',
    description:
      'Architecture, requirements, data models, APIs, security, and rollout plan.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'technical',
    defaultTheme: 'minimal',
    recommendedFormats: ['docx', 'md', 'pdf', 'html'],
    requiredSections: [
      'Overview & Goals',
      'Requirements',
      'Architecture & Data Flow',
      'API / Data Model',
      'Security & Edge Cases',
      'Rollout & Testing Plan',
    ],
    systemBlueprint:
      'Author a rigorous Technical Specification / RFC. Include: 1) Problem Statement & Non-Goals, 2) Functional & Non-Functional Requirements, 3) System Architecture (include a clean Mermaid diagram block when helpful), 4) Data Models & Interfaces/Contracts, 5) Security & Privacy Considerations, and 6) Testing Strategy & Rollout Milestones.',
    clarificationHints:
      'Clarify target tech stack, scale/constraints, or whether API contracts/diagrams should be prioritized.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Overview & Goals\n\n### Non-Goals\n\n## 2. Requirements\n\n### Functional Requirements\n- FR-1: ...\n\n### Non-Functional Requirements\n- NFR-1: ...\n\n## 3. Architecture & Data Flow\n\n## 4. Data Model & Interfaces\n\n## 5. Security & Edge Cases\n\n## 6. Verification & Rollout Plan\n`,
  },
  {
    id: 'protocol',
    labelKey: 'artifacts.modeProtocol',
    descKey: 'artifacts.modeProtocolDesc',
    label: 'Meeting Minutes / Protocol',
    description:
      'Participants, agenda, key decisions, action items table, and blockers.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'formal',
    defaultTheme: 'minimal',
    recommendedFormats: ['docx', 'md', 'pdf', 'html', 'xlsx'],
    requiredSections: [
      'Meeting Details & Participants',
      'Agenda',
      'Discussion & Key Decisions',
      'Action Items',
      'Risks & Next Steps',
    ],
    systemBlueprint:
      'Author clear, objective Meeting Minutes / Formal Protocol. Include: 1) Meeting Header Table (Date, Location/Channel, Chair, Attendees, Absent), 2) Agenda Items, 3) Summary of Discussion & Recorded Decisions (numbered DEC-1, DEC-2...), 4) Action Items Table (ID | Action | Owner | Due Date | Priority | Status), and 5) Open Blockers & Next Meeting Date.',
    clarificationHints:
      'Clarify meeting participants/roles or whether decisions need formal voting/sign-off formatting.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Meeting Details\n\n| Field | Details |\n| :--- | :--- |\n| **Date** | — |\n| **Chair** | — |\n| **Participants** | — |\n\n## 2. Agenda\n\n1. Topic 1\n\n## 3. Key Decisions\n\n- **DEC-1**: ...\n\n## 4. Action Items\n\n| ID | Action | Owner | Due Date | Status |\n| :--- | :--- | :--- | :--- | :--- |\n| AI-1 | ... | — | — | Open |\n`,
  },
  {
    id: 'proposal',
    labelKey: 'artifacts.modeProposal',
    descKey: 'artifacts.modeProposalDesc',
    label: 'Business Proposal / Offer',
    description:
      'Value proposition, scope of work, timeline, pricing table, and next steps.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'executive',
    defaultTheme: 'vane',
    recommendedFormats: ['docx', 'pdf', 'pptx', 'html', 'md'],
    requiredSections: [
      'Executive Summary',
      'Problem & Proposed Solution',
      'Scope & Deliverables',
      'Timeline & Milestones',
      'Investment & Pricing',
      'Next Steps',
    ],
    systemBlueprint:
      'Author a persuasive, structured Business Proposal. Include: 1) Executive Summary, 2) Client Challenge & Proposed Solution, 3) Detailed Scope & Deliverables, 4) Delivery Timeline & Milestones Table, 5) Pricing / Resource Estimate Table, 6) Assumptions & Terms, and 7) Next Steps.',
    clarificationHints:
      'Clarify client segment, budget/timeline scale, or pricing model (fixed-price vs T&M) if unspecified.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Executive Summary\n\n## 2. Challenge & Proposed Solution\n\n## 3. Scope & Deliverables\n\n## 4. Timeline & Milestones\n\n| Phase | Deliverable | Duration | Target Date |\n| :--- | :--- | :--- | :--- |\n| Phase 1 | Discovery | 2 weeks | — |\n\n## 5. Investment & Pricing\n\n| Item | Description | Cost |\n| :--- | :--- | :--- |\n| Core Scope | — | — |\n\n## 6. Next Steps\n`,
  },
  {
    id: 'audit',
    labelKey: 'artifacts.modeAudit',
    descKey: 'artifacts.modeAuditDesc',
    label: 'Audit & Risk Assessment',
    description:
      'Audit scope, compliance status, severity matrix, and remediation roadmap.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'formal',
    defaultTheme: 'corporate',
    recommendedFormats: ['docx', 'pdf', 'xlsx', 'html', 'md'],
    requiredSections: [
      'Audit Scope & Criteria',
      'Overall Rating & Summary',
      'Findings & Severity Matrix',
      'Detailed Observations',
      'Remediation Plan',
    ],
    systemBlueprint:
      'Author a thorough Audit & Risk Assessment Report. Include: 1) Scope, Standards/Criteria & Methodology, 2) Overall Posture Summary, 3) Findings Matrix Table (ID | Area | Finding | Severity [Critical/High/Medium/Low] | Status), 4) Detailed Findings (Evidence, Impact, Root Cause, Recommendation), and 5) Prioritized Remediation Roadmap with Owners & Target Timelines.',
    clarificationHints:
      'Clarify the audit standard/framework (e.g. ISO 27001, OWASP, GDPR, internal financial) or severity scale if ambiguous.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## 1. Audit Scope & Criteria\n\n## 2. Executive Summary & Overall Rating\n\n## 3. Findings Matrix\n\n| ID | Domain | Finding | Severity | Status |\n| :--- | :--- | :--- | :--- | :--- |\n| AUD-01 | — | — | High | Open |\n\n## 4. Detailed Findings & Evidence\n\n## 5. Remediation Roadmap\n`,
  },
  {
    id: 'academic',
    labelKey: 'artifacts.modeAcademic',
    descKey: 'artifacts.modeAcademicDesc',
    label: 'Academic Paper / Literature Review',
    description:
      'Abstract, introduction, methodology, synthesis table, discussion, bibliography.',
    defaultKind: 'docx',
    defaultFormat: 'docx',
    defaultTone: 'academic',
    defaultTheme: 'academic',
    recommendedFormats: ['docx', 'pdf', 'md', 'html'],
    requiredSections: [
      'Abstract',
      'Introduction',
      'Methodology',
      'Synthesis & Results',
      'Discussion & Limitations',
      'Conclusions & References',
    ],
    systemBlueprint:
      'Author a rigorous Academic Paper or Literature Review. Include: Abstract, Introduction & Research Questions, Methodology / Selection Criteria, Synthesis of Evidence (with structured comparison tables and strict [1], [2] citations), Discussion & Research Gaps, and Conclusions.',
    clarificationHints:
      'Clarify research focus, citation depth, or comparative angle if the topic is broad.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## Abstract\n\n## 1. Introduction\n\n## 2. Methodology\n\n## 3. Synthesis & Results\n\n| Author / Source | Method | Key Finding | Limitations |\n| :--- | :--- | :--- | :--- |\n| — | — | — | — |\n\n## 4. Discussion & Research Gaps\n\n## 5. Conclusions\n`,
  },
  {
    id: 'spreadsheet',
    labelKey: 'artifacts.modeSpreadsheet',
    descKey: 'artifacts.modeSpreadsheetDesc',
    label: 'Spreadsheet / Excel Workbook',
    description:
      'Clean multi-sheet structured tables ready for .xlsx and .csv export.',
    defaultKind: 'spreadsheet',
    defaultFormat: 'xlsx',
    defaultTone: 'concise',
    defaultTheme: 'corporate',
    recommendedFormats: ['xlsx', 'csv', 'tsv', 'json', 'md'],
    requiredSections: ['Summary Sheet', 'Data Tables'],
    systemBlueprint:
      'Author structured tabular data optimized for multi-sheet Excel (.xlsx) and CSV export. Place a descriptive heading (## Sheet Name) directly above each GFM Markdown table so each table becomes a cleanly named Excel worksheet. Keep numeric columns cleanly formatted as plain numbers where calculations apply, avoid merged cells or narrative clutter inside cells, and include a Summary/Totals table where appropriate.',
    clarificationHints:
      'Clarify desired columns, time granularity, or whether multiple sheets (e.g. Summary + Raw Data) are preferred.',
    starterTemplate: (title: string) =>
      `# ${title}\n\n## Summary\n\n| Category | Count | Value | Share |\n| :--- | ---: | ---: | ---: |\n| Item A | 10 | 1000 | 50% |\n| Item B | 10 | 1000 | 50% |\n\n## Detailed Records\n\n| ID | Name | Category | Amount | Status |\n| :--- | :--- | :--- | ---: | :--- |\n| 1 | Sample | Item A | 1000 | Active |\n`,
  },
  {
    id: 'presentation',
    labelKey: 'artifacts.modePresentation',
    descKey: 'artifacts.modePresentationDesc',
    label: 'Slide Deck / PowerPoint',
    description:
      'Structured slides separated by --- with speaker notes, ready for .pptx.',
    defaultKind: 'presentation',
    defaultFormat: 'pptx',
    defaultTone: 'executive',
    defaultTheme: 'vane',
    recommendedFormats: ['pptx', 'pdf', 'html', 'md'],
    requiredSections: [
      'Title Slide',
      'Agenda',
      'Content Slides',
      'Summary Slide',
    ],
    systemBlueprint:
      'Author a crisp, presentation-ready Slide Deck formatted in Markdown. Separate EVERY slide strictly with a horizontal rule `---` on its own line. Each slide MUST start with a single `# Slide Title` (or `## Slide Title`), followed by 3-5 concise bullet points (max ~12-15 words each) or a compact GFM comparison table. Add optional speaker notes at the bottom of slides using `<!-- notes: Speaker talking points here -->`. Aim for 7-12 slides ending with Conclusions & Next Steps.',
    clarificationHints:
      'Clarify target audience, number of slides, or visual emphasis (executive pitch vs technical walkthrough).',
    starterTemplate: (title: string) =>
      `# ${title}\n\nExecutive Overview & Key Takeaways\n\n<!-- notes: Welcome the audience and introduce the main objective. -->\n\n---\n\n## Agenda\n\n- Context and problem statement\n- Key findings and data\n- Proposed solution\n- Timeline and next steps\n\n---\n\n## Key Insights\n\n- Insight 1: Concise data-backed point\n- Insight 2: Strategic implication\n- Insight 3: Recommended action\n\n---\n\n## Conclusions & Next Steps\n\n- Agree on scope and owners\n- Launch phase 1 execution\n`,
  },
  {
    id: 'code',
    labelKey: 'artifacts.modeCode',
    descKey: 'artifacts.modeCodeDesc',
    label: 'Code / Script / Config',
    description:
      'Production-ready source code, SQL, scripts, or structured configs.',
    defaultKind: 'code',
    defaultFormat: 'code',
    defaultTone: 'technical',
    defaultTheme: 'minimal',
    recommendedFormats: ['code', 'txt', 'md'],
    requiredSections: [],
    systemBlueprint:
      'Output clean, complete, production-grade raw source code or configuration inside <artifact_update> with the proper `language` attribute set (e.g., typescript, python, sql, bash, json, yaml, html). Do NOT wrap the payload in outer triple backticks inside <artifact_update>. Include brief docstrings and defensive error handling.',
    clarificationHints:
      'Clarify programming language, runtime/framework, or input/output contract if ambiguous.',
    starterTemplate: (title: string) =>
      `// ${title}\n\nexport function main() {\n  return 'ready';\n}\n`,
  },
];

export const ARTIFACT_QUICK_TRANSFORMS: QuickTransformConfig[] = [
  {
    id: 'expand',
    labelKey: 'artifacts.transformExpand',
    fallbackLabel: 'Expand Details',
    instruction:
      'Expand and enrich this artifact with deeper analysis, concrete examples, edge cases, and supporting details while preserving its existing structure.',
  },
  {
    id: 'executive_summary',
    labelKey: 'artifacts.transformExecSummary',
    fallbackLabel: 'Executive Summary',
    instruction:
      'Condense and restructure this artifact into a crisp Executive Summary highlighting key takeaways, metrics, risks, and decisions.',
  },
  {
    id: 'formal_tone',
    labelKey: 'artifacts.transformFormal',
    fallbackLabel: 'Formalize Tone',
    targetMode: 'statement',
    instruction:
      'Rewrite this artifact in a formal, official institutional tone suitable for a formal statement or executive submission, ensuring complete metadata and conclusion sections.',
  },
  {
    id: 'add_table',
    labelKey: 'artifacts.transformAddTable',
    fallbackLabel: 'Add Summary Table',
    instruction:
      'Add a clear, well-structured Markdown summary/comparison table synthesizing the core metrics, items, or findings from this artifact while keeping existing content intact.',
  },
  {
    id: 'to_slides',
    labelKey: 'artifacts.transformToSlides',
    fallbackLabel: 'Convert to Slides',
    targetMode: 'presentation',
    targetKind: 'presentation',
    instruction:
      'Transform this document into a crisp presentation deck with slides separated by `---`, each having a `# Title`, concise bullet points or compact table, and `<!-- notes: ... -->` speaker notes.',
  },
];

const MODE_MAP = new Map<ArtifactMode, ArtifactModeConfig>(
  ARTIFACT_MODES.map((m) => [m.id, m]),
);

export const VALID_ARTIFACT_KINDS: ArtifactKind[] = [
  'note',
  'docx',
  'code',
  'diagram',
  'table',
  'spreadsheet',
  'presentation',
  'pdf',
  'html',
  'data',
];

export const VALID_ARTIFACT_MODES: ArtifactMode[] = ARTIFACT_MODES.map(
  (m) => m.id,
);

export const VALID_ARTIFACT_TONES: ArtifactTone[] = [
  'formal',
  'executive',
  'technical',
  'academic',
  'concise',
];

export function isValidArtifactKind(val: unknown): val is ArtifactKind {
  return (
    typeof val === 'string' &&
    VALID_ARTIFACT_KINDS.includes(val as ArtifactKind)
  );
}

export function isValidArtifactMode(val: unknown): val is ArtifactMode {
  return (
    typeof val === 'string' &&
    VALID_ARTIFACT_MODES.includes(val as ArtifactMode)
  );
}

export function getArtifactModeConfig(
  mode?: ArtifactMode | string | null,
): ArtifactModeConfig {
  if (mode && MODE_MAP.has(mode as ArtifactMode)) {
    return MODE_MAP.get(mode as ArtifactMode)!;
  }
  return MODE_MAP.get('general')!;
}

export function getKindForFormat(
  format?: string | null,
  fallbackKind: ArtifactKind = 'note',
): ArtifactKind {
  const f = (format || '').toLowerCase().trim();
  switch (f) {
    case 'docx':
      return 'docx';
    case 'xlsx':
      return 'spreadsheet';
    case 'pptx':
      return 'presentation';
    case 'pdf':
      return 'pdf';
    case 'html':
      return 'html';
    case 'csv':
    case 'tsv':
      return 'table';
    case 'json':
    case 'yaml':
    case 'yml':
    case 'xml':
      return 'data';
    case 'svg':
    case 'mmd':
      return 'diagram';
    case 'code':
    case 'ts':
    case 'tsx':
    case 'js':
    case 'py':
    case 'sql':
    case 'sh':
      return 'code';
    case 'md':
    case 'txt':
      return 'note';
    default:
      return fallbackKind;
  }
}

export interface ExportFormatOption {
  id: string;
  label: string;
  ext: string;
  isClientPrint?: boolean;
}

export function getAvailableExportFormats(
  kind: ArtifactKind,
  language?: string | null,
): ExportFormatOption[] {
  const lang = (language || '').toLowerCase();

  if (kind === 'code') {
    return [
      {
        id: 'native',
        label: lang ? lang.toUpperCase() : 'Source',
        ext: lang || 'txt',
      },
      { id: 'txt', label: 'Plain Text (.txt)', ext: 'txt' },
      { id: 'md', label: 'Markdown (.md)', ext: 'md' },
      { id: 'html', label: 'HTML (.html)', ext: 'html' },
    ];
  }

  if (kind === 'diagram') {
    const isSvg = lang === 'svg';
    return [
      {
        id: isSvg ? 'svg' : 'mmd',
        label: isSvg ? 'SVG (.svg)' : 'Mermaid (.mmd)',
        ext: isSvg ? 'svg' : 'mmd',
      },
      { id: 'md', label: 'Markdown (.md)', ext: 'md' },
      { id: 'html', label: 'HTML (.html)', ext: 'html' },
      { id: 'txt', label: 'Plain Text (.txt)', ext: 'txt' },
    ];
  }

  if (kind === 'data') {
    const ext =
      lang === 'yaml' || lang === 'yml'
        ? 'yaml'
        : lang === 'xml'
          ? 'xml'
          : 'json';
    return [
      { id: ext, label: `${ext.toUpperCase()} (.${ext})`, ext },
      { id: 'txt', label: 'Plain Text (.txt)', ext: 'txt' },
      { id: 'xlsx', label: 'Excel (.xlsx)', ext: 'xlsx' },
      { id: 'csv', label: 'CSV (.csv)', ext: 'csv' },
    ];
  }

  if (kind === 'html') {
    return [
      { id: 'html', label: 'HTML (.html)', ext: 'html' },
      {
        id: 'pdf',
        label: 'PDF (Print / Save)',
        ext: 'pdf',
        isClientPrint: true,
      },
      { id: 'txt', label: 'Plain Text (.txt)', ext: 'txt' },
    ];
  }

  if (kind === 'table' || kind === 'spreadsheet') {
    return [
      { id: 'xlsx', label: 'Excel (.xlsx)', ext: 'xlsx' },
      { id: 'csv', label: 'CSV (.csv)', ext: 'csv' },
      { id: 'tsv', label: 'TSV (.tsv)', ext: 'tsv' },
      { id: 'json', label: 'JSON (.json)', ext: 'json' },
      { id: 'docx', label: 'Word (.docx)', ext: 'docx' },
      {
        id: 'pdf',
        label: 'PDF (Print / Save)',
        ext: 'pdf',
        isClientPrint: true,
      },
      { id: 'html', label: 'HTML (.html)', ext: 'html' },
      { id: 'md', label: 'Markdown (.md)', ext: 'md' },
    ];
  }

  if (kind === 'presentation') {
    return [
      { id: 'pptx', label: 'PowerPoint (.pptx)', ext: 'pptx' },
      {
        id: 'pdf',
        label: 'PDF (Print / Save)',
        ext: 'pdf',
        isClientPrint: true,
      },
      { id: 'docx', label: 'Word (.docx)', ext: 'docx' },
      { id: 'html', label: 'HTML (.html)', ext: 'html' },
      { id: 'md', label: 'Markdown (.md)', ext: 'md' },
    ];
  }

  // Document-centric kinds: note, docx, pdf
  return [
    { id: 'docx', label: 'Word (.docx)', ext: 'docx' },
    { id: 'pdf', label: 'PDF (Print / Save)', ext: 'pdf', isClientPrint: true },
    { id: 'html', label: 'HTML Report (.html)', ext: 'html' },
    { id: 'md', label: 'Markdown (.md)', ext: 'md' },
    { id: 'xlsx', label: 'Excel Tables (.xlsx)', ext: 'xlsx' },
    { id: 'pptx', label: 'PowerPoint (.pptx)', ext: 'pptx' },
    { id: 'txt', label: 'Plain Text (.txt)', ext: 'txt' },
    { id: 'json', label: 'JSON (.json)', ext: 'json' },
  ];
}
