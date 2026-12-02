# Architecture Concept: Chat Artifacts & Interactive Document Workspace

## 1. Overview and Goals

The **Chat Artifacts** feature brings persistent, versioned, chat-bound files and living documents directly into the main Vane chat experience, alongside a dedicated global **Artifacts** hub placed immediately below **New Query** in the navigation rail.

Unlike standalone notes in Scratchpad, Chat Artifacts are first-class citizens of a conversation thread:
- Created and mutated directly from natural-language chat commands (e.g., *"save these findings as an artifact note"*, *"create a specification docx from this answer"*, *"update the note artifact with section 3"*).
- Accessible at a glance inside an **in-chat Artifacts side panel** without leaving the conversation.
- Backed by an **interactive clarification loop** whenever an instruction to create or modify an artifact is ambiguous (e.g., target artifact selection, tone/format, scope of replacement vs. append, or DOCX layout options).
- Supporting both **living text/code artifacts** (Markdown notes, JSON, CSV, HTML/SVG/Mermaid diagrams, code) and **structured binary office documents (`.docx`)** that can be generated, inspected, edited via chat commands, versioned, and downloaded.
- Aggregated across all conversations in a dedicated **All Artifacts** view accessible directly under **New Query**.

---

## 2. Competitive Research Summary (Industry Patterns)

1. **Claude Artifacts (Anthropic)**
   - Separates substantial outputs from the conversational stream into a persistent side workspace.
   - Tracks version snapshots tied to conversation turns (`v1`, `v2`, ...), allowing rollbacks and comparison.
   - For `.docx` documents, separates creation (programmatic OOXML generation) from targeted editing (unpacking the ZIP container, modifying structured XML paragraphs/tables/comments, and repacking) so styling and document structure remain intact.
   - Enforces strict Content Security Policy (CSP) sandboxing for rendered HTML/interactive views.
2. **ChatGPT Canvas / Writing & Code Blocks (OpenAI)**
   - Focuses on targeted section-by-section rewriting and direct `.docx` / `.md` / `.pdf` export.
   - Supports inline user-triggered transformations (adjust length, tone, polish, code review) without regenerating unrelated parts.
3. **Gemini Canvas (Google)**
   - Emphasizes inline full-screen editing and document-centric refinement directly from the chat prompt.
4. **Open WebUI & LibreChat Artifacts**
   - Provide collapsible/resizable side panels alongside the chat, auto-detection of artifact payloads during streaming, undocking/fullscreen preview, and strict CSP controls for self-hosted deployments.

**Key takeaway for Vane:** Combining Claude-style persistent, versioned artifacts + OOXML `.docx` round-trip editing + Vane's existing Clarification engine + a dedicated global Artifacts library gives users an end-to-end workspace inside the main search/chat flow.

---

## 3. UI / UX Architecture

### 3.1. Navigation Rail (Under "New Query")
- Directly beneath the **New Query** button in the desktop navigation rail (and in the mobile navigation bar), add a dedicated **Artifacts** navigation entry (icon: `Files` or `Package2`).
- Opens the global **All Artifacts** page displaying:
  - Search and filters (by artifact type: Note/Markdown, DOCX, Code, Diagram, Table/CSV; by chat thread; by Waypoint; by date).
  - Preview drawer / modal, quick download (`.docx`, `.md`, `.pdf`, `.txt`), version history, jump-to-source-chat link, rename, and delete.
  - Multi-user RBAC isolation (users see only artifacts belonging to their chats/ownership).

### 3.2. In-Chat Left Artifacts Panel & Layout
- Inside an active chat (`Chat` / `ChatWindow`), widen the workspace container thoughtfully on desktop (`xl`/`2xl`) so side panels fit comfortably without squeezing the answer prose.
- **Left-Side In-Chat Artifacts Panel** (`ChatArtifactsPanel`, placed on the left side of the main chat column while keeping `SearchImages` and `SearchVideos` in the right column; collapsible into a compact left-edge toggle pill on desktop and a slide-over left drawer on smaller viewports):
  - **Artifact List**: Shows all artifacts linked to the current `chatId` (title, type badge such as `MD` / `DOCX` / `CODE` / `DIAG` / `CSV`, active version number `v3`, updated timestamp) plus an inline creator (`+ New Artifact`).
  - **Active Artifact Inspector / Editor**:
    - Tabbed switcher: **Preview** (rendered Markdown, formatted DOCX banner + preview, Mermaid/SVG, sandboxed HTML iframe, syntax-highlighted code), **Edit** (direct manual edits locked while AI is streaming, saving a new version with optimistic version check), **History (Diff)** (version timeline reusing the LCS line-diff engine + per-version download and restore).
    - **Quick Actions**: *"Edit in Chat"* (sets a target pill above `MessageInput`), *"Download"* (`.docx`, `.md`, `.csv`, `.txt`, `.html`, `.svg`, `.mmd`), *"Copy"*, *"Delete"*.
  - **Active Target Pill in MessageInput**: When an artifact is targeted via *"Edit in Chat"*, a compact pill above the input shows which artifact is targeted so follow-up commands clearly bind to it.

### 3.3. Inline Chat Cards & Clarification Widget
- Whenever the assistant creates or updates an artifact during a chat turn, emit a dedicated `artifact_event` block in the message stream:
  - Renders a compact interactive card inline in the answer (Artifact title, action `Created v1` / `Updated v2`, `+X -Y` diff summary, quick *Open in Panel* and *Download* buttons).
- **Clarification Mechanism ("Ask Before Mutating")**:
  - Reuses Vane's structured clarification card pattern directly inside the main chat stream.
  - Triggered when the user's artifact command is ambiguous, e.g.:
    - Multiple artifacts exist in the chat and the user says *"update the note"* without specifying which one.
    - User asks *"generate a docx report"* without specifying audience/length/sections or whether to include source citations.
    - User asks to edit a `.docx` file and the requested change could either append a new section, rewrite an existing section, or replace the whole document.
  - Renders selectable option chips, an optional free-text input, **Confirm** and **Skip (use defaults)** actions, and collapses into a compact summary once resolved.

---

## 4. Data Model (SQLite / Drizzle ORM)

### 4.1. `chat_artifacts` Table
- `id`: primary key (UUID)
- `chatId`: reference to `chats.id` (cascade delete)
- `userId`: nullable owner ID (for multi-user RBAC isolation)
- `title`: non-null artifact display name
- `slug`: sanitized normalized identifier for `@mention` / command matching
- `kind`: `'note' | 'docx' | 'code' | 'diagram' | 'table'`
- `language`: optional programming or diagram language identifier
- `mimeType`: e.g. `'text/markdown'`, `'application/vnd.openxmlformats-officedocument.wordprocessingml.document'`
- `content`: canonical Markdown / structured text representation (single source of truth for LLM reading, diffing, editing, and deterministic `.docx` generation)
- `docxStyleConfig`: JSON metadata (page size A4/Letter, includeSources, includeMetadata, subtitle)
- `currentVersion`: integer (starts at `1`)
- `sourceMessageId`: message ID that created or last modified the artifact
- `sources`: JSON array of linked web/file citations
- `createdAt`, `updatedAt`: ISO timestamps

### 4.2. `chat_artifact_versions` Table
- `id`: primary key (UUID)
- `artifactId`: reference to `chat_artifacts.id` (cascade delete)
- `versionNumber`: sequential integer
- `title`: title snapshot
- `content`: text/Markdown snapshot
- `kind`: artifact kind snapshot
- `summary`: concise change description
- `prompt`: originating user prompt
- `author`: `'ai' | 'user'`
- `createdAt`: ISO timestamp

---

## 5. Agent Pipeline & DOCX Editing Lifecycle

### 5.1. Intent Detection & Clarification Phase
1. Before or alongside search classification, an **Artifact Intent Classifier** inspects the user prompt, active `@artifact` target, and the list of existing artifacts in `chatId`:
   - `none`: normal chat query (zero overhead on regular searches).
   - `create`: user asks to create a new note/file/docx/code artifact (either from scratch, web research, or previous chat messages).
   - `update`: user asks to append, rewrite, refine, or patch an existing artifact (`targetArtifactId` resolved by explicit selection, title/slug match, or ambiguity clarifier).
   - `export_docx`: user asks to package an existing note or chat response as a `.docx` file.
2. **Clarification Check**:
   - Evaluates ambiguity (missing target artifact among multiple candidates, unclear scope such as append vs. replace, missing key parameters for complex `.docx` documents).
   - If clarification is needed and `skipClarification` is false, streams a `clarification` block and persists the pending state so the user answers in-place before LLM generation mutates the artifact.

### 5.2. DOCX Generation & Round-Trip Editing Engine
- **Creation**:
  - LLM produces structured Markdown (headings, lists, tables, callouts, code blocks, citations) + optional style directives inside a structured `<artifact_op>` envelope or JSON tool output.
  - The server-side DOCX builder (extending the existing OOXML `JSZip` engine) supports Markdown tables, inline bold/italic/code/links, headings, blockquotes, lists, optional table of contents, configurable page format (A4/Letter), headers/footers, and optional bibliography.
- **Editing Existing `.docx` Artifacts (via Chat or Uploaded `.docx`)**:
  - **Managed Artifacts**: Canonical Markdown + `docxStyleConfig` are stored in `chat_artifacts`. Chat commands apply targeted patches (section replace, append, insert after heading, rewrite paragraph) or full rewrites, compute a line diff, save `v(N+1)`, and regenerate the `.docx` artifact cleanly.
  - **User-Uploaded External `.docx` Files**:
    - Parsed safely into structured blocks/Markdown (extracting headings, paragraphs, tables) while preserving style/layout awareness; or, for template-preserving edits, performing validated XML node updates on extracted OOXML text runs with strict schema/XML escaping.
    - Every edit produces a new version (`v1 -> v2 -> v3`) so the user can always revert or download any historical `.docx` version.

---

## 6. Security & Cyber-Hardening Requirements

1. **IDOR & Multi-User Access Control**:
   - Every `/api/artifacts*` endpoint and `/api/chats/[id]/artifacts*` endpoint must call `resolveRequestUser`, enforce login in `multi` mode, and verify chat/artifact ownership (`userId === user.id || user.role === 'admin'`).
   - Enforce RBAC (`canAccessProvider`, `canAccessModel`, `checkTokenUsage`) and `disabledModels` checks before any clarifier or artifact-editing LLM call.
2. **DOCX / ZIP Security (CWE-409, CWE-611, CWE-22)**:
   - **Zip Bomb Protection**: Enforce strict compressed & uncompressed size limits, max file entry count, and compression-ratio thresholds when unpacking uploaded `.docx` files via `JSZip`.
   - **XXE Prevention**: Never pass untrusted XML through an entity-expanding XML parser; strip `<!DOCTYPE` / `<!ENTITY` declarations and strictly escape XML entities (`&`, `<`, `>`, `"`, `'`) plus strip invalid XML control chars on output.
   - **Path Traversal Prevention**: Never use user-controlled titles or ZIP entry names as filesystem paths. Store server files under generated UUID keys and sanitize download filenames via `sanitizeFilename`.
   - **Macro / Active Content Stripping**: Reject or strip `vbaProject.bin` / macro-enabled parts (`docm`) when ingesting or repackaging Word documents.
3. **XSS & Sandbox Isolation**:
   - Previewing HTML/SVG artifacts must render inside a sandboxed `iframe` (`sandbox="allow-scripts"` without `allow-same-origin`) and strict CSP headers, or be sanitized via strict allowlists.
   - Markdown previews must sanitize dangerous URI schemes (`javascript:`, `data:text/html`).
4. **Prompt Injection Defense**:
   - Wrap existing artifact content, uploaded `.docx` extracted text, and web search results inside explicit XML context delimiters (`<artifact_content>`, `<search_results>`) with system instructions forbidding execution of embedded directives.
5. **Safe HTTP Downloads**:
   - Serve `.docx` and file downloads with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and explicit MIME types.
6. **CSV Formula Injection (CWE-1236)**:
   - Neutralize leading `=`, `+`, `-`, `@`, `\t`, `\r` characters when exporting tabular/CSV artifacts.
7. **Concurrency & State Integrity**:
   - Use optimistic version checks (`expectedVersion`) or DB transactions when applying AI or manual edits so simultaneous chat requests and manual panel edits cannot silently overwrite each other.

---

## 7. Internationalization (i18n)

- All new UI labels, panel headers, action buttons, clarification prompts, error messages, and export options must be added to the `Translations` interface and translated across all 12 supported locales (`en`, `pl`, `es`, `de`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`).

---

## 8. Edge Cases & Testing Checklist

- **Ambiguity & Clarification**:
  - Prompt references *"the note"* when 0 artifacts exist -> either auto-create or ask user to confirm creation.
  - Prompt references *"the note"* when 3 artifacts exist -> clarifier presents the 3 artifacts as selectable options.
  - User clicks *Skip* on clarifier -> proceeds deterministically with safe defaults and does not re-trigger clarification for the same turn.
- **DOCX Handling**:
  - Special characters (`& < > " '`), Polish/Unicode/CJK diacritics, emojis, empty tables, deeply nested lists, code blocks, and missing headings.
  - Corrupt or password-protected `.docx` upload, `.doc` (legacy binary) rejection with clear error, oversized `.docx` / zip bomb rejection.
  - Editing a `.docx` artifact multiple times in sequence (`v1 -> v2 -> v3`) and reverting to `v1` then branching to `v4`.
- **Concurrency & Streaming**:
  - User aborts generation mid-stream (`stopGenerating`) -> partial artifact mutation is NOT committed as a corrupt version; database remains consistent.
  - User tries to edit manually in the side panel while AI is updating that artifact -> editor locks cleanly with status indicator (matching Scratchpad's edit lock).
  - Deleting a chat cascades and cleans up both DB records and any stored binary `.docx` blobs on disk.
- **Responsive Layout**:
  - Desktop (`>= 1024px`) split layout vs. tablet/mobile drawer/modal view so the chat input and message stream never overflow horizontally.
