# Architecture Concept: Multi-Mode & Multi-Format Chat Artifacts Studio

## 1. Overview and Goals

The **Chat Artifacts Studio** brings persistent, versioned, multi-mode and multi-format files directly into the main Vane chat experience and the global **Artifacts** hub.

Unlike standalone notes in Scratchpad, Chat Artifacts are first-class citizens of a conversation thread:

- Created and refined directly from natural-language prompts or via the interactive **File & Document Mode Selector** attached to the chat input bar.
- Supporting **11 specialized authoring modes** (General Document, Analytical Report, Formal Statement, Technical Specification / RFC, Meeting Minutes / Protocol, Business Proposal, Audit & Risk Report, Academic Paper, Excel Spreadsheet, Slide Deck, Code / Script) with mode-specific structural blueprints, tone controls, and contextual clarification prompts.
- Backed by a **multi-format export engine** capable of converting and downloading artifacts as `.docx` (themed, with optional cover/metadata table, table of contents, headers/footers & page numbers), multi-sheet `.xlsx` workbooks, `.pptx` presentations, print-ready `.pdf` (via browser print engine with full Unicode/CJK support), standalone `.html`, `.md`, `.csv`, `.tsv`, `.json`, `.yaml`, `.xml`, `.svg`, `.mmd`, raw code, and `.zip` bundles.
- Supporting **secure file import** directly into the chat artifact panel (`.docx`, `.md`, `.txt`, `.csv`, `.tsv`, `.json`, `.yaml`, `.html`, `.svg`, and source code).

---

## 2. Document Modes & Authoring Blueprints

The central mode registry defines structural rubrics, recommended output formats, default visual themes, default tones (`formal`, `executive`, `technical`, `academic`, `concise`), and starter templates:

1. **`general` (General Document)**: Flexible Markdown note or summary (`.md`, `.docx`, `.pdf`, `.html`, `.txt`).
2. **`report` (Analytical Report)**: Executive summary, context & objectives, methodology, data analysis with comparison tables, risks, and prioritized recommendations.
3. **`statement` (Formal Statement)**: Periodic activity/financial/operational statement featuring an identification & reporting period table, task & KPI fulfillment matrix, variance/incident analysis, and formal sign-off block.
4. **`specification` (Technical Specification / RFC)**: Goals & non-goals, functional/non-functional requirements, architecture & Mermaid flow diagrams, data/API contracts, security, and rollout/verification plan.
5. **`protocol` (Meeting Minutes / Protocol)**: Meeting details header, agenda, numbered decisions, structured Action Items table (owner, due date, status), and open blockers.
6. **`proposal` (Business Proposal)**: Value proposition, challenge & solution, scope & deliverables, milestone schedule, pricing table, and next steps.
7. **`audit` (Audit & Risk Assessment)**: Audit criteria, posture rating, severity matrix (Critical/High/Medium/Low), detailed findings, and remediation roadmap.
8. **`academic` (Academic Paper / Literature Review)**: Abstract, introduction, methodology, synthesis tables with grounded citations, research gaps, and references.
9. **`spreadsheet` (Excel Workbook)**: Clean Markdown tables preceded by descriptive headings (`## Sheet Name`), compiled into distinct styled worksheets in `.xlsx`.
10. **`presentation` (Slide Deck)**: Slides separated by `---` with concise bullets, comparison tables, and `<!-- notes: ... -->` speaker notes, compiled into `.pptx`.
11. **`code` (Code / Script / Config)**: Production-ready raw source code, SQL, scripts, or structured configuration.

---

## 3. UI / UX Architecture

### 3.1. Chat Input Studio Controls

- **Document Mode Selector** in both the empty-chat and active-chat input toolbars allows toggling File & Document Mode, choosing one of the 11 modes, overriding the target output format (`.docx`, `.xlsx`, `.pptx`, `.pdf`, `.html`, `.md`, `.csv`, `.json`, `.yaml`, `code`), selecting writing tone, and configuring clarification policy (`auto`, `always`, `never`).
- **Active Mode Pill** appears above the chat input whenever a mode is active so users can verify or clear it before sending.
- **Active Target Pill** binds follow-up prompts directly to a chosen artifact for targeted edits.

### 3.2. In-Chat Left Artifacts Panel

- **Header Actions**: Import file from disk, download all chat artifacts as a `.zip` bundle (when multiple exist), create a new artifact from a mode starter skeleton, or collapse the panel.
- **Tabbed Inspector**:
  - **Preview**: Mode-aware renderer featuring document metrics (word count, estimated pages), interactive multi-sheet table filtering & sorting for `table`/`spreadsheet`, interactive slide deck stage with speaker notes for `presentation`, CSP-sandboxed `iframe` for HTML/SVG, Mermaid diagrams, and syntax-highlighted code/JSON validation.
  - **Edit**: Direct manual editing locked while AI is streaming, protected by optimistic concurrency checks.
  - **Style & Meta**: Persistent customization of document mode, visual theme (`vane`, `corporate`, `academic`, `minimal`), slide deck theme, page size (`A4`/`LETTER`), cover/metadata card, table of contents, headers & page numbers, author, organization, document reference ID, and reporting period.
  - **History (Diff)**: Line-by-line diff timeline with per-version multi-format download and non-destructive rollback.
- **Quick AI Transform Bar**: One-click actions (_Expand Details_, _Executive Summary_, _Formalize Tone_, _Add Summary Table_, _Convert to Slides_) that invoke targeted updates on the active artifact.

### 3.3. Global Artifacts Hub

- Displays all artifacts accessible to the current user across conversations with filtering by **Kind/Format** and **Document Mode**, sorting, multi-select **ZIP Bundle Export** (in native formats or batch-converted to `.docx`, `.xlsx`, `.pptx`, `.html`, `.md`), and a **Start Creating in Mode** launcher.

---

## 4. Data Model (SQLite / Drizzle ORM)

### 4.1. `chat_artifacts` Table

- `id`, `chat_id` (cascade delete), `user_id` (RBAC owner)
- `title`, `slug`, `kind`, `mode` (default `'general'`), `target_format`, `language`, `mime_type`
- `content` (canonical Markdown / structured text)
- `docx_style_config` (JSON metadata storing theme, tone, pageSize, cover/TOC/page-number flags, author, organization, documentNumber, reportingPeriod, slideTheme)
- `current_version`, `source_message_id`, `sources`, `created_at`, `updated_at`

### 4.2. `chat_artifact_versions` Table

- `id`, `artifact_id` (cascade delete), `version_number`, `title`, `content`, `kind`, `mode`, `summary`, `prompt`, `author` (`'ai' | 'user'`), `created_at`

---

## 5. Multi-Format Export & Import Engine

- **OpenXML Word (`.docx`)**: Pure archive builder supporting 4 visual themes, formal cover/metadata table, auto-extracted table of contents, page-numbered headers and footers, GitHub-style callouts, nested lists, code blocks, tables, and bibliography.
- **OpenXML Excel (`.xlsx`)**: Pure archive builder extracting multiple Markdown tables (or CSV/JSON datasets) into named worksheets (sanitized to 31 characters with uniqueness enforcement), styled headers, frozen header rows, auto-fitted column widths, numeric type detection, and strict formula neutralization.
- **OpenXML PowerPoint (`.pptx`)**: Pure archive builder converting `---`-delimited slides (or H2-section fallback) with titles, bullets, tables, speaker notes, and bibliography slides.
- **Print-to-PDF & Standalone HTML**: Reusable print HTML engine producing styled reports with full UTF-8 / diacritic / CJK / Mermaid support.
- **Structured Data & Text**: Safe RFC 4180 `.csv` / `.tsv` (with UTF-8 BOM), structured `.json`, `.yaml`, `.xml`, `.md`, `.txt`, `.svg`, `.mmd`, and `.zip` archives with `manifest.json`.
- **Reliable Stream Finalization & Live Authoring**: As the assistant streams an artifact, real-time `artifactStreaming` events progressively populate the live preview in the side panel while isolating model `<think>` reasoning blocks so internal planning tokens never leak into the artifact payload. Both primary completion and context-overflow/timeout retry branches commit the final version cleanly.
- **Grounded Sources & Mandatory Web Research**: Every artifact creation and update turn always executes live web/source research (with no offline or model-only bypass); collected sources are stored with the artifact, rendered as clickable inline citations and a collapsible sources panel in the UI, and included in exported documents.

---

## 6. Security & Cyber-Hardening Requirements

1. **IDOR & Multi-User Access Control**:
   - All artifact list, read, update, delete, download, import, and bundle-export endpoints verify the authenticated user, enforce login in `multi` mode, and validate artifact and parent chat ownership (`userId === user.id || user.role === 'admin'`).
2. **ZIP / OOXML Import Defense (CWE-409, CWE-611, CWE-22)**:
   - Enforces 10 MB upload limit, ZIP magic-byte verification, max 500 archive entries, 30 MB total uncompressed limit, and 100:1 max compression ratio before reading entries.
   - Rejects path traversal entry names (`..`, leading slashes), macro-enabled formats (`.docm`, `.xlsm`, `.pptm`), `vbaProject` / ActiveX binary parts, and legacy binary `.doc`.
   - Strips `<!DOCTYPE` and `<!ENTITY` declarations prior to XML parsing and escapes all XML entities and control characters on export.
3. **Spreadsheet Formula Injection Protection (CWE-1236)**:
   - Neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` characters across `.csv`, `.tsv`, and `.xlsx` string cells (never emitting `<f>` formula tags).
4. **XSS & Sandbox Isolation**:
   - HTML and SVG previews render inside a sandboxed `iframe` without `allow-same-origin`, with an injected strict `Content-Security-Policy` meta tag (`default-src 'none'`).
   - Downloads enforce `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and `Content-Security-Policy: sandbox` on active markup formats.
5. **Prompt Injection Defense**:
   - Existing artifact bodies and imported file contents are wrapped inside explicit XML data delimiters instructing the model to treat them strictly as untrusted document data.
6. **Concurrency & State Integrity**:
   - Manual edits enforce optimistic version checks (`expectedVersion`), returning HTTP 409 on conflict; streaming aborts never commit partial artifact mutations.

---

## 7. Beta Feature Flag & Opt-In Lifecycle

- **Settings Toggle (`enableArtifactsBeta`, default `false`)**:
  - Managed inside **Settings → Beta Options** alongside other experimental capabilities and synchronized immediately via the `client-config-changed` event.
  - All visible surfaces (sidebar navigation link, navbar panel button, collapsed drawer trigger, chat panel header, mode selector header, and global Artifacts hub title) display a `BETA` badge.
- **Clean Disable Behavior**:
  - When toggled off, all in-chat artifact panels, mode selectors, navigation links, and save-as-artifact actions are hidden, and chat requests skip backend artifact intent evaluation and clarification gates so standard chat flows remain unaffected.
  - Visiting the global Artifacts route directly while disabled displays a Beta status card with a direct shortcut to **Settings → Beta Options**, while preserving previously saved database records until re-enabled.
