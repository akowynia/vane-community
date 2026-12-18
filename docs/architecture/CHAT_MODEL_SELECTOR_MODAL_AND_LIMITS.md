# Chat Model Selector Modal View and Per-Model Limit Visibility

## Overview

When an instance configures many AI providers and dozens of local or cloud models, selecting and searching inside a narrow popover dropdown becomes cumbersome. In addition, administrators and end users need immediate visibility into active token quotas—both general account budgets and per-model limits—at the exact moment they choose a model for chatting or rewriting a response.

This feature introduces:

1. A user-configurable **Chat Model Selector View** preference (`dropdown` vs. `modal`) stored on the client and synchronized in real time.
2. A spacious **Modal Dialog** picker featuring provider filter tabs, instant search across model display names, model keys, and provider names, a responsive multi-column model grid, and a quick-filter for limited models.
3. Unified **Per-Model & General Token Quota Visibility** across both the modal view and the compact dropdown lists (including the chat input selector and the message rewrite selector).

---

## Architecture & Concepts

### 1. View Mode Preference (`modelSelectorStyle`)

- **Allowed Values**: `'dropdown'` (default compact popover list) or `'modal'` (full modal dialog with grid cards and provider tabs).
- **Persistence & Sync**: Stored in browser `localStorage` under the `modelSelectorStyle` key, validated strictly to the `'dropdown' | 'modal'` union, and synchronized across mounted components via the `client-config-changed` and `storage` browser events.
- **Configuration Discovery**: Registered in the Preferences section of the application settings with visual layout preview cards as well as a dropdown selector.
- **Quick Toggle**: A compact layout toggle button inside both the dropdown header and the modal header lets any user (including non-admin members in multi-user mode who do not have access to admin settings) switch between views directly from the chat bar.

### 2. Modal Picker Experience

Clicking the model selector button in modal mode opens an accessible dialog featuring:

- **Autofocused Search Bar**: Filters simultaneously by model display name, canonical model key, and provider name, with a quick-clear action and keyboard Escape support.
- **Provider Tabs**: Displays `All` and individual configured providers with live model counts, allowing users to narrow large model catalogs (e.g., Ollama, OpenAI, Anthropic, Gemini) in one click.
- **Limited Models Filter**: When at least one visible model has configured per-model token limits, a dedicated filter button isolates models with active quotas.
- **Responsive Card Grid**: Renders 1–3 columns depending on viewport width. Each card highlights the active model, displays the model name (plus technical model key when distinct), and embeds per-model usage and quota progress indicators.

### 3. Per-Model Quotas & Usage Summary

#### Server Aggregation

The authentication session profile endpoint aggregates token telemetry and effective limits for the requesting identity:

- **Effective General Limits (`effectiveLimits`)**: Resolves 5-hour, daily (24h), weekly (7d), monthly, and per-request token limits, falling back from user overrides to global limits for non-administrator accounts.
- **Effective Per-Model Limits (`effectiveModelLimits`)**: Merges user-level `modelLimits` overrides with `globalLimits.modelLimits` (or guest limits for guest sessions) per `modelKey`.
- **Per-Model Usage (`modelUsage`)**: Aggregates rolling 5-hour, 24-hour, and 7-day token consumption per `modelKey` from recorded statistics. The database query window accounts for the minimum of the start of the current month and 7 days ago so weekly windows remain accurate across month boundaries.
- **Enforcement Awareness (`limitsEnforced`)**: Indicates whether quota exhaustion is enforced (`true` for non-admin roles, `false` for administrators), allowing the UI to distinguish informational quota previews from active enforcement blocks.

#### Client Presentation

- **General Usage Banner**: Displayed at the top of both the modal and the compact dropdown whenever general limits are active, with color-coded progress bars (bronze below 80%, amber at 80%+, red when reached under enforcement).
- **Per-Model Quota Badges**:
  - In **Modal Mode**, each model card displays window-specific progress bars (`5h`, `24h`, `7d`, and `Max/req`) with compact formatting (`k` / `M`) and exact numeric tooltips.
  - In **Dropdown Mode** (chat selector and message rewrite selector), each model row displays compact inline quota chips and a `Limit reached` badge if an enforced quota is exhausted.
- **Freshness**: Opening the dropdown or modal refreshes the session usage summary asynchronously without blocking model selection if the telemetry request fails.

---

## Security & Edge Cases

- **Tenant / User Isolation**: In multi-user mode, per-model usage queries are strictly scoped to the authenticated caller's `userId` (`eq(modelStats.userId, user.id)`), ensuring users never observe token consumption from other accounts.
- **Server-Side Authority**: Client-side badges and limit indicators are strictly informational; all authorization and rate-limit enforcement remains server-side on request execution.
- **Input Validation**: Client configuration helpers and server config validation reject any value outside `'dropdown'` or `'modal'`.
- **Edge Cases Handled**:
  - Zero-value limits (`0`) are handled explicitly (`typeof val === 'number' && val >= 0`) rather than treated as falsy/unlimited, preventing division by zero in percentage calculations.
  - Extremely long model identifiers (e.g., quantized GGUF or repository paths) truncate cleanly without breaking grid alignment or overlapping quota badges.
  - Empty filter states provide a one-click reset action.
