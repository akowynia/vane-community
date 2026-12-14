# Chat Flashcards Mode & Anki CSV Export

## Overview

The **Chat Flashcards** mode enables users to transform any completed chat conversation—or a specific message turn—into structured, spaced-repetition study flashcards directly within the chat interface. The feature combines AI-assisted focus clarification, an inline interactive configuration editor, persistent storage beneath the final chat message, inline editing, and multi-format text exports led by Anki-compatible CSV.

---

## 1. User Workflow & Entry Points

```mermaid
flowchart TD
    A["Trigger: Navbar button or Message action bar"] --> B["Expand Inline Flashcard Editor below message"]
    B --> C["AI analyzes conversation and suggests focus topics"]
    C --> D["User picks focus chips, custom notes, style, count, scope, language"]
    D --> E["AI generates atomic flashcards via Provider Queue"]
    E --> F["Persist flashcards block on the last message"]
    F --> G["Render interactive Flashcard Deck Viewer under last message"]
    G --> H["Study (flip cards), Edit inline, or Download CSV / TSV / MD / JSON"]
```

### Entry Points

1. **Top Chat Navbar**: A dedicated **Make Flashcards** button sits immediately beside the Export (`Share`) and Delete (`DeleteChat`) controls. It remains disabled while a response is still streaming or when no completed text response exists.
2. **Per-Message Action Bar**: A compact flashcards icon sits alongside Copy and Text-to-Speech under each message, allowing users to start creating flashcards anchored directly below that message.

### Inline Clarification & Focus Editor

- Expanding the editor opens an inline card panel directly beneath the anchor message without navigating away from the conversation.
- Upon opening, the editor triggers a clarification pass over the selected conversation scope to suggest:
  - A focused clarifying question,
  - 3–5 concrete, conversation-specific focus topic chips (multi-select),
  - A concise suggested deck name.
- If automatic topic detection fails or times out, the editor degrades gracefully and lets the user enter custom focus instructions and proceed with generation.
- Users can customize:
  - **Source Scope**: Entire conversation, last response only, or the single anchored message.
  - **Card Style**: Basic (Question & Answer), Anki Cloze (`{{c1::...}}`), Definitions, or Mixed.
  - **Card Count**: 5, 10, 15, or 20 cards.
  - **Output Language**: Auto-detect from chat or explicitly select one of the supported languages.

---

## 2. Persistence & Display Under the Last Message

- Generated flashcard sets are stored as a `flashcards` response block attached to the last usable message in the conversation database record.
- Re-generating flashcards replaces any older flashcard block across the thread so only one active set is maintained on the final message.
- Beneath the last chat message, the **Flashcard Deck Viewer** provides:
  - **Study Mode**: Interactive flip cards with progress indicator, previous/next navigation, tag badges, and card shuffling.
  - **List & Edit Mode**: Inline editing of front text, back text, and tags, adding custom cards, and deleting individual cards (persisted via `PATCH`), as well as removing the entire deck (`DELETE`).

---

## 3. Export Formats & Security Controls

### Supported Export Formats (Text-Only, Non-Binary)

- **CSV (`.csv`)**: Primary Anki- and Excel-compatible export featuring `Front,Back,Tags` columns, RFC 4180 quoting, and a UTF-8 BOM prefix for reliable diacritic rendering.
- **Anki TSV (`.txt`)**: Tab-separated import format with `#separator:tab`, `#html:true`, `#deck:...`, and `#tags column:3` headers for direct Anki deck mapping.
- **Markdown (`.md`)** and **JSON (`.json`)**: Human-readable study notes and structured backup payloads.

### Security & Resilience Measures

- **IDOR & Multi-User Authorization**: All flashcard endpoints verify user authentication and check chat ownership (or admin role) in multi-user mode before reading, generating, updating, or deleting flashcards.
- **RBAC, Model Access & Quotas**: Enforces disabled-model checks, provider/model permissions, and rolling token limits before invoking any LLM.
- **Provider Queue & Telemetry**: Generation and clarification requests are scheduled through the provider queue manager and logged in model statistics.
- **Prompt Injection Defense**: Conversation text and user focus inputs are strictly wrapped in delimited XML context tags with explicit system instructions prohibiting execution of directives embedded in scraped sources.
- **Structured Output Fallback**: Attempts schema-enforced structured generation first and falls back to text generation with resilient JSON repair and reasoning-tag stripping (`<think>`, `<thought>`, `<thinking>`) for smaller or local models.
- **CSV Formula Injection Prevention (CWE-1236)**: Cells beginning with `=`, `+`, `-`, `@`, tab, or carriage return are neutralized with a leading apostrophe during CSV generation.
- **Filename & HTML Sanitization**: Exported filenames are sanitized against path traversal and invalid characters, and TSV HTML fields escape angle brackets and ampersands while preserving safe line breaks.
