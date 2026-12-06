# Beta Options & Experimental Features Architecture

## 1. Overview and Purpose

The **Beta Options** system provides an isolated, user-configurable management panel within Settings for experimental laboratory features. It enables early access to cutting-edge features while ensuring core platform stability by allowing users to toggle new capabilities on or off as desired.

The Beta features managed under this panel include **AI Presentations** (`enablePresentations`), **Presenton Presentations (MCP)** (`enablePresentonBeta`), and **Chat Artifacts & Document Studio** (`enableArtifactsBeta`).

---

## 2. Key Capabilities

1. **Dedicated Settings Tab**:
   - A dedicated **Beta Options** section in the main Settings dialogue.
   - Identified by an experimental laboratory icon (`FlaskConical`) and distinct visual styling.
   - Informative laboratory banner clarifying that features in this section are in active testing and continuous development.

2. **Feature Flags**:
   - **AI Presentations (`enablePresentations`)**:
     - Controls availability of multimedia slide deck creation, deep research workflows, and presentation authoring tools.
     - When enabled, presentation creation entry points appear in the Scratchpad workspace with distinct `BETA` visual indicators.
     - When disabled, presentation creation buttons are cleanly removed, preserving a streamlined notes-only environment.
   - **Presenton Presentations (`enablePresentonBeta`)**:
     - Controls the Presenton MCP presentation optimization mode in chat.
   - **Chat Artifacts & Document Studio (`enableArtifactsBeta`, default `false`)**:
     - Opt-in toggle controlling all Chat Artifacts Studio entry points across the application (sidebar navigation item, navbar toggle, in-chat left artifacts drawer/panel, chat input document mode selector, message save-as-artifact action, and global Artifacts Hub).
     - Marks visible artifact entry points and panel headers with a `BETA` badge.
     - When disabled, hides artifact authoring/panel UI, shows an informative Beta notice with a direct shortcut to **Settings → Beta Options** on the global Artifacts page, and skips artifact intent classification on chat requests while preserving existing stored artifact records.

3. **Reactivity & Instant Synchronization**:
   - Toggling flags automatically dispatches the `client-config-changed` event.
   - Workspace views dynamically re-evaluate feature flags without requiring a full page reload.

---

## 3. Architecture and Data Flow

```mermaid
flowchart TD
    A["Settings Dialogue"] --> B["Beta Options Section"]
    B --> C["Feature Flag: enablePresentations Switch"]
    C --> D["Storage & State Dispatcher"]
    D -->|"Event: client-config-changed"| E["Scratchpad Workspace"]
    E -->|"Flag True"| F["Show 'New Presentation' Buttons (BETA badge)"]
    E -->|"Flag False"| G["Hide Presentation Creation Entrypoints"]
    B --> H["Feature Flag: enableArtifactsBeta Switch"]
    H -->|"Event: client-config-changed"| I["Chat UI, Sidebar & Artifacts Hub"]
    I -->|"Flag True"| J["Show Artifacts Panel, Mode Selector & Nav (BETA badge)"]
    I -->|"Flag False"| K["Hide Artifact UI & Skip Chat Artifact Classification"]
```

---

## 4. Configuration Schema

- **Config Manager**:
  - `beta.enablePresentations`: boolean flag with validation.
  - `beta.enablePresentonBeta`: boolean flag with validation.
  - `beta.enableArtifactsBeta`: boolean flag with validation, defaulting to `false` for new setups and migrations.
  - Whitelisted in allowed configuration keys.
- **Client Registry**:
  - `getEnablePresentations()`: client-side accessor querying persistent storage with fallback to active defaults.
  - `getEnablePresentonBeta()`: client-side accessor for Presenton MCP presentation mode.
  - `getEnableArtifactsBeta()`: SSR-safe client-side accessor returning `false` unless explicitly enabled in persistent client storage.

---

## 5. Multi-language Localization

All textual labels, section names, badges, and descriptions for Beta Options are localized across all 12 supported languages (`en`, `pl`, `de`, `es`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`).
