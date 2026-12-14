# Architecture Concept: AI Presentation Generator (Slide Deck Engine V2)

## 1. Introduction and Purpose

The **AI Presentations** module is an extension of the Scratchpad workspace in Vane that enables users to build crisp, executive-grade, visually diverse 16:9 slide decks grounded in multi-step web research, interactive clarification, editable planning, batched synthesis, and targeted single-slide refinement.

The existing notes mode (`note`) remains fully functional alongside dedicated presentation mode (`presentation`) and batch research mode (`batch`).

---

## 2. Multi-Stage Generation Pipeline (V2)

```mermaid
flowchart TD
    A["New presentation modal"] --> B["Topic, slide count, theme, audience, research intensity, round & token limits"]
    B --> C["Clarification interview with persisted resolution states"]
    C -->|"Skip or round limit reached"| D["Outline & Research Query Planner (Action Titles + Layouts)"]
    D -->|"Inline edits or chat revision"| D
    D -->|"Accept plan"| E["Intensity-controlled Deep Research (2 to 6 queries)"]
    E --> F["Evidence Brief Extraction (Verified Fact Sheet)"]
    F --> G["Batched Slide Synthesis (chunks of 4 slides + self-heal validation)"]
    G --> H["Interactive 16:9 Multi-Layout Canvas & OpenXML PPTX Export"]
    H -->|"Targeted single-slide action or chat edit"| I["Surgical Single-Slide Editor"]
    I --> H
```

### Key Pipeline Improvements

1. **Startup AI Model Selection**: Right inside the presentation creation dialog (and in the workspace top bar), users can select any RBAC-authorized chat model with inline quota badges and full modal search, persisting `{ providerId, key }` in presentation metadata so clarification, planning, and slide synthesis start immediately on the chosen model.
2. **Persisted Clarification Loop**: Answers and skip actions update the stored clarification block status (`resolved` or `skipped`) in SQLite so reloading a workspace never re-opens completed questions.
3. **Editable & Revisable Plan**: Before generation begins, users can edit slide titles, goals, visual types, and layouts directly inside `PresentationPlanWidget`, reorder/add/remove slides, customize research queries, or ask for surgical plan revisions in chat without regenerating from scratch.
4. **Intensity-Controlled Research & Evidence Brief**:
   - `researchIntensity` (`speed`, `balanced`, `quality`) controls query depth (2, 4, or 6 queries) and context token budgets.
   - Retrieved web snippets are sanitized and distilled into a compact **Verified Fact Sheet** (`Evidence Brief`) containing comparable numbers with exact source indices and short verbatim quotes before slide generation starts.
5. **Batched Slide Synthesis & Self-Healing**:
   - Approved plans are synthesized in contiguous batches (4 slides per batch) with narrative continuity summaries so 12–20 slide decks never suffer mid-deck truncation.
   - Live `presentation_progress` events report each phase (`researching`, `synthesizing_facts`, `generating_slides`, `validating`, `editing_slide`) and progressively stream completed slides onto the canvas.
   - Post-generation validation automatically fills in any omitted trailing slides to guarantee exact slide-count parity.
6. **Targeted Single-Slide Editing**:
   - Follow-up prompts or canvas quick actions (`Improve slide`, `Condense`) edit only the targeted slide while keeping surrounding slides intact and avoiding redundant re-research unless fresh quantitative data is requested.

---

## 3. Assertion-Evidence Content Model & 16:9 Multi-Layout System

Slides follow an **Assertion-Evidence** design rather than document prose dumps:

- **Action Titles**: Every slide heading states a concrete thesis or insight rather than a generic topic label.
- **Scannable Slide Budget**: On-slide text stays concise (45–90 words) while full presenter context, transitions, and nuance live in `<!-- speaker: ... -->` speaker notes.
- **Dedicated 16:9 Layouts** (via `<!-- layout: ... -->` or automatic structural inference):
  - `hero`: Editorial title cover with accent bar, subtitle, and short framing highlights.
  - `split`: 2-column grid pairing concise bullet takeaways with a chart, diagram, visual block, or table.
  - `kpi`: Stat card grid (`metrics` / `kpi`) displaying large values, deltas, and citation badges.
  - `timeline`: Sequential step-by-step `process` flow with directional connectors.
  - `two-column`: Side-by-side `comparison` columns with themed accent borders.
  - `table`: High-contrast native Markdown comparison tables.
  - `diagram`: Compact Mermaid architecture/sequence diagrams rendered via `MermaidBlock`.
  - `closing`: Executive synthesis and actionable next steps.

---

## 4. Grounded Charts, Visual Blocks & Theme Fidelity

### 4.1. Multi-Series Grounded Chart Schema

`SlideChartRenderer` supports `bar`, `line`, `pie`, and `doughnut` charts with single or multiple series, negative-value baselines, axis labels, unit suffixes, and hover tooltips displaying `exactQuote` and source domain. Single-point charts automatically promote into a KPI metric card instead of rendering a degenerate 1-bar chart.

```json
{
  "type": "bar",
  "title": "Inference throughput across GPUs (tok/s)",
  "xAxisLabel": "Model",
  "yAxisLabel": "Tokens / sec",
  "unit": "tok/s",
  "series": [
    {
      "name": "FP16",
      "data": [
        {
          "label": "Llama 3 8B",
          "value": 140,
          "sourceIndex": 1,
          "exactQuote": "Llama 3 8B achieves 140 tok/s"
        }
      ]
    }
  ],
  "sourceCitations": [1],
  "verifiedFromSearch": true
}
```

### 4.2. Structured Visual Blocks & Theme Support

- `SlideVisualRenderer` renders `kpi_grid`, `metric_card`, `process_flow`, `comparison`, `cards`, and `vector_infographic` blocks.
- Both `PresentationCanvas` and its child renderers adapt contrast, typography, surfaces, and table styling across all five themes (`dark-modern`, `minimal-light`, `cyber-tech`, `business-emerald`, `warm-gold`), including full light-mode readability for `minimal-light` and live theme switching from the canvas toolbar.
- Resilient slide parsing (`slideParser`) uses JSON repair fallback and fence-aware splitting so horizontal rules or array indices inside code blocks never corrupt slides or citations.

---

## 5. OpenXML PowerPoint (`.pptx`) Export

The OpenXML exporter generates 16:9 PresentationML archives via `JSZip` with:

- **No Duplicate Cover Slide**: When Slide 1 uses the `hero` layout, it becomes the native title slide directly rather than prepending a redundant synthetic cover.
- **Vector Charts & Visual Shapes**: Charts render as proportional grouped vector bar or breakdown shapes; `kpi_grid`, `process_flow`, `comparison`, `cards`, and Mermaid flow summaries render as native styled shapes alongside native OOXML tables.
- **Rich Inline Formatting & Overflow Protection**: Preserves `**bold**` and `*italic*` runs in OOXML paragraphs and applies `normAutofit` so content never collides with slide footers.
- **Speaker Notes & Bibliography**: Splits multi-line speaker notes into proper notes-slide paragraphs with valid body placeholder metadata and appends an optional bibliography slide.

---

## 6. Security Controls

- **URL Protocol Sanitization**: External links in Markdown, chart citations, and visual attributions are strictly validated to `http:` and `https:` protocols (`javascript:`, `data:`, and `vbscript:` URIs are blocked).
- **Safe Markdown & Diagram Rendering**: Dangerous HTML elements (`script`, `iframe`, `object`, `embed`, `form`, `style`, `link`, `meta`) are stripped in slide rendering, and Mermaid runs with `securityLevel: 'strict'`.
- **Prompt Injection Mitigation**: Untrusted web snippets are stripped of control characters and XML delimiter tags before entering `<search_results>` and `<evidence_brief>`.
- **Bounded Parsing & OOXML Validation**: Slide, series, point, table-row, and diagram limits prevent unbounded parsing payloads; hex colors and XML text nodes are strictly validated and escaped during PPTX generation.

---

## 7. Multi-language Support (i18n)

All presentation controls, progress banners, editor actions, and fallback labels are localized across all 12 supported languages (`pl`, `en`, `de`, `es`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`).
