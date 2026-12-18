# Changelog

## [1.4.0]

### Added

- **Desktop Application (Beta) — macOS & Windows**: Introduced standalone Electron desktop builds in two editions — **Full** (bundled portable Python 3.12 + embedded SearXNG runtime with Waitress WSGI, automatic DNS fallback probe, and settings live-reload) and **Slim** (lightweight package connecting to an external or Docker SearXNG instance) — distributed as macOS `.dmg`/`.zip` (`arm64` and `x64`) and Windows NSIS installer / portable `.exe` (`x64`). Marked across the desktop launcher, Settings UI, and documentation as **Beta** (unsigned installers; macOS Gatekeeper / Windows SmartScreen override may be required on first launch).
- **Self-Service Password Change & Admin Password Reset (#12)**: Added `POST /api/auth/change-password` for authenticated users (including config-backed single-user admins) with `scrypt` verification and login rate limiting, a collapsible password-change form in `LoginDialog`, and admin-initiated password resets via `PATCH /api/users/[id]` in the Access Control Users tab.
- **Email Password Reset via Admin-Configured SMTP Relay (#12)**: Added `users.email` and `password_reset_tokens` schema/migrations, an SMTP relay configuration panel in Access Control Security (vault-encrypted password, SSRF-guarded host validation, and test-email action), `PATCH /api/auth/me` email management, `POST /api/auth/forgot-password` and `POST /api/auth/reset-password` with single-use 30-minute SHA-256 hashed tokens, per-IP and per-identifier rate limiting, and a public `/reset-password` recovery page, localized across all 12 supported languages.

### Fixes & Improvements

- **SearXNG Persistence & Connection Diagnostics**: Fixed `SEARXNG_API_URL` persistence, unified connection handling, surfaced search errors cleanly in assistant steps and settings diagnostics, and added desktop runtime mode detection in `/api/config` and Settings.
- **Desktop Packaging & Cross-Target Native Addons**: Upgraded `better-sqlite3` to `13.2.0` (N-API compatibility), staged cross-platform `@napi-rs/canvas` bindings and `onnxruntime-node` Windows shared libraries (`onnxruntime.dll`, `DirectML.dll`), guarded the Unix-only `pwd` import in embedded `searx/valkeydb.py` on Windows, and hardened Electron loopback security (`Host` check + ephemeral `VANE_DESKTOP_TOKEN`).
- **CI, Docker & Linting**: Migrated linting to ESLint 9 flat config (`eslint.config.mjs`), updated all three `Dockerfile*` variants to copy `eslint.config.mjs` instead of the removed `.eslintrc.json`, and fixed `.github/workflows/desktop-release.yaml` matrix resolution and tag version extraction (`vane-community-v*`).

## [1.3.3]

### Fixes & Improvements

- **Single-User Network Access & `API_KEY` UI Login (#11)**: Simplified Single-User network access by removing `NetworkLockGate` and `NETWORK_UNLOCK_TOKEN` lockouts so default local, LAN, and Docker bridge NAT deployments work seamlessly unless a global `API_KEY` or network exposure with an administrator password is configured. Added direct `API_KEY` sign-in support in `AuthGateScreen` and `LoginDialog` via `/api/auth/login`, updated `/api/auth/me` to report `authRequired`, `exposeToNetwork`, `hasAdminPassword`, and `hasEnvApiKey` prior to login, added a mobile bottom-bar login button in `Sidebar`, and hardened `resolveHeaders()` / `isHeadersLike()` against non-standard `Headers` adapters.
- **Mermaid Diagram Sanitization & Prompt Standardization**: Unified Mermaid diagram normalization (`cleanMermaidChart` and `detectMermaidDiagramType`) across interactive chat rendering and print/PDF exports, scoped flowchart auto-quoting rules so `sequenceDiagram` and other diagram types are preserved intact, and standardized shared Mermaid and callout prompt instructions across Search and Deep Research pipelines.

## [1.3.2]

### Fixes

- **Root Layout Crash with `API_KEY` and Network Exposure (`c.get is not a function`)**: Fixed `isHeadersLike()` misclassifying the Next.js `headers()` `HeadersAdapter` as a `Request` (and deduplicated the shared helper across `isApiKeyAuthorized()` and `isSetupRequestAuthorized()`), which caused root layout requests to throw an HTTP 500 for remote clients in Single-User mode with `API_KEY` set and "Expose to network" enabled, as well as during remote first-run setup verification. The same bug silently dropped the verified socket IP header in the root layout, so loopback requests were treated as non-local and shown the network lock gate.

## [1.3.1]

### Security & Fixes

- **Single-User Network Recovery Gate (`NetworkLockGate` & `NETWORK_UNLOCK_TOKEN`)**: Added a browser recovery unlock flow for existing Single-User instances upgraded to v1.3.0+ when accessed over non-loopback paths (such as Docker bridge NAT, reverse proxies, or LAN) while network exposure is disabled. Instead of locking out the UI with a raw `403` JSON payload, the root layout now renders an isolated unlock gate backed by a one-time 128-bit `NETWORK_UNLOCK_TOKEN` (logged at startup with `0600` persistence) or `API_KEY`, rate-limited verification, and mandatory administrator password setup when no password or global `API_KEY` is configured, while keeping API and MCP endpoints strictly locked until unlocked.
- **Single-User Remote Session Consistency**: Updated RBAC guards and client auth initialization so non-loopback requests in Single-User mode with network exposure enabled require a valid administrator session cookie, global `API_KEY`, or administrator API key instead of receiving virtual local administrator privileges.
- **12-Language Localization**: Added localized `networkLock` recovery UI strings across all 12 supported languages.

## [1.3.0]

### Security & Hardening

- **Proxy & Network Boundary Hardening**: Removed trust in the `Host` header for local access detection; proxy middleware now validates verified TCP socket peer addresses and honors forwarded headers only from configured trusted reverse proxies.
- **First-Run Setup Protection**: Protected incomplete instances from remote takeover by requiring local loopback access, a valid global API key, or a one-time bootstrap `SETUP_TOKEN` (verified via a rate-limited Setup Wizard unlock gate and automatically cleared upon setup completion).
- **Session Secret & Database Account Verification**: Replaced the static fallback HMAC secret with a persistent random secret stored with strict file permissions, and enforced active database account lookups for administrator session claims in multi-user mode.
- **Remote Login & Bearer Token Enforcement**: Disabled passwordless login in single-user mode when no administrator password is configured, rejected invalid Bearer and `x-api-key` credentials directly in proxy middleware, and enforced authentication and ownership checks across search and scratchpad version/template endpoints.
- **RBAC, Ownership & Quota Enforcement**: Clamped generated and updated API keys so they cannot exceed their owner's provider, model, or daily token limits; enforced chat ownership verification before writing to existing conversations; and applied model permissions and rolling token quotas across the API key playground, image, suggestion, video, and search endpoints.
- **SSRF Redirect & Rate-Limiter Defenses**: Added hop-by-hop SSRF revalidation and sensitive-header stripping on cross-origin redirects for fast web scraping and cron webhooks; hardened Discover guest rate limiting to rely only on trusted client IPs and enforce a strict LRU bucket cap; and updated source favicons to transmit only hostnames rather than full URLs.
- **Supply Chain, CI/CD & Container Hardening**: Eliminated shell interpolation of workflow dispatch inputs in the Docker build workflow; bound default Docker Compose ports to localhost with hardened Presenton defaults; pinned SearXNG source commits and Python build dependencies; and upgraded production dependencies (`next`, `better-sqlite3`, `axios`, `zod`, `protobufjs`, `tar`, and related transitive packages) to eliminate all critical vulnerabilities.

### Added

- **Discover Hub**: Added a regional news and topic discovery hub with curated feeds, custom sources, saved searches, and natural-language search.
- **Chat Artifacts & Document Studio**: Introduced a multi-mode interactive document workspace inside chats with live streaming previews, version history, and multi-format export.
- **Chat Flashcards Mode**: Added interactive flashcard generation and a deck viewer with Anki CSV export.
- **Model Selector Modal & Quota Visibility**: Added a full modal model selector with provider tabs and per-model quota visibility, alongside model-level access control and per-model token limits.
- **MCP Management Enhancements**: Added in-place MCP server editing, session invalidation, dynamic token management, and mutually exclusive external scraper routing (#9).
- **Agent Skills & Synchronization Tooling**: Added canonical workspace agent skills with automated multi-client synchronization verification.

### Fixed & Improved

- **Presentation Pipeline V2**: Redesigned AI presentation generation with a two-stage evidence and planning pipeline and multi-layout canvas.
- **Streaming & Large Local Model Resilience**: Added Ollama context sizing, a chat stream watchdog with abort support, and deep research engine lifecycle improvements.
- **Batch Search & Scratchpad Reliability**: Migrated batch search storage to IndexedDB, increased payload limits, and modularized markdown citation sanitization in the Scratchpad editor.
- **Docker Build Compatibility**: Upgraded `better-sqlite3` to N-API prebuilt binaries and skipped unnecessary native rebuild scripts during container installs for reliable multi-architecture Docker builds.

## [1.2.2]

### Fixed & Improved

- Docker AMD64 & CI Dependency Installation: Resolved a critical CI and Docker build failure during `yarn install` where `onnxruntime-node` (transitive dependency of `@huggingface/transformers`) failed on Linux x64 environments attempting to download non-existent GPU/CUDA binary archives (`404 Not Found`). Configured CUDA installation skip flags via `.npmrc`, Dockerfiles (`Dockerfile`, `Dockerfile.slim`, `Dockerfile.mcp`), and GitHub Actions workflows, guaranteeing reliable builds across all architectures.

## [1.2.1]

### Fixed & Improved

- Mermaid Diagram Browser Rendering: Resolved a regression where Mermaid diagrams failed to render in the chat interface due to layout measurement container styling; implemented non-destructive off-screen geometry preservation for SVG `.getBBox()` calculations (Issue: #8)
- Critical DOM Removal Prevention: Fixed a catastrophic DOM deletion bug in Mermaid error cleanup where text-matching against "Syntax error in text" inadvertently removed the root application container in Scratchpad
- Docker Build Reliability: Eliminated build-time crashes (`TypeError: Cannot read properties of null (reading '1')` in `@next/font/google`) during `RUN yarn build` in Docker by decoupling compilation from external Google Fonts endpoints and leveraging asynchronous runtime font loading with robust fallbacks
- Scratchpad Clarifier Optimization: Refined clarification evaluation heuristics to prevent redundant clarifier prompts when users request direct syntax corrections, code repairs, or diagram fixes
- Clarification Data Resilience: Guarded clarification option arrays and JSON data parsing against null/undefined runtime exceptions during note loading

### Added

- Interactive Diagram Controls: Added tabbed toolbar controls to Mermaid blocks allowing users to seamlessly toggle between rendered SVG diagrams and raw source code, complete with instant copy and a retry mechanism (Issue: #8)
- 12-Language Diagram Localization: Provided localized strings for diagram controls, tabs, and error states across English, Polish, German, Spanish, French, Italian, Japanese, Korean, Portuguese, Russian, Ukrainian, and Chinese
- Architectural Documentation: Documented Mermaid diagram rendering lifecycle, DOM isolation, security defenses, and prompting standards

## [1.2.0]

### Security & Access Control

- Administrator Self-Demotion & Account Protection: Prevented administrators from demoting their own administrator privileges or disabling their own accounts, eliminating lock-out vulnerabilities and reinforcing role-based access control (Issue: #3)
- Token Limit Validation & Sanitization: Enforced strict sanitization and validation for all user token limits (5-hour, daily, weekly, monthly, and per-request limits), rejecting non-integer or negative inputs (Issue: #3)
- Database Schema Migrations: Added automated schema migrations for token limit fields in the SQLite database layer

### Added

- Bulk & Selective Deletion Mode: Introduced unified multi-item selection and deletion across Library chats, Waypoints, Crons, Scratchpads, and Batch Search workspaces with confirmation dialogues, bulk selection toolbars, and server-side authorization checks
- Bulk Selection & Multi-Format Document Export: Added multi-item selection and bundled archive export for batch research outputs into PDF, Markdown, HTML, and JSON/CSV files with summary indexes
- Scoped Batch Query Studio & LLM Context Overflow Resilience: Implemented modular section slicing and smart context navigation for high-volume batch search items in Scratchpad, preventing LLM token context overflow
- Scratchpad Conversation History Reset: Added on-demand chat history clearing for Scratchpad workspaces with confirmation prompts
- Batch Search Floating Status Minimization: Added ability to hide, minimize, and restore the floating batch execution status widget across navigation views
- Pull Request & Branch Verification Pipeline: Automated continuous integration workflow validating TypeScript types and production builds for branches and pull requests
- Full 12-Language Localization: Complete translation coverage across 12 languages for bulk actions, export dialogs, token limits, and scratchpad tools

### Fixed & Improved

- Mermaid Diagram Syntax Auto-Repair: Enhanced parsing resilience in message rendering by auto-quoting labels containing special characters, parentheses, and slashes to prevent rendering failures

## [1.1.2]

### Fixed

- Model Reasoning & Thinking Stream Isolation: Encapsulated internal thinking/reasoning streams (`reasoning_content`, `reasoning`, `thinking`, `thinking_delta`) inside `<think>...</think>` tags across OpenAI, Groq, Ollama, and Anthropic providers, preventing reasoning tokens from leaking into responses
- Thinking Tag Normalization: Unified alternative tags (`<thought>`, `<thinking>`) into canonical `<think>` tags across chat rendering, JSON sanitization, print export, and navigation utilities
- Batch Search Note Quality: Separated reasoning logic from search responses in `/api/search` and Batch Search notes, adding an on-demand collapsible thinking process inspector while keeping final research notes clean
- Batch Search Document & CSV Exports: Sanitized exported compiled documents, CSVs, and Scratchpad notes against thinking tag leakage
- Mermaid Diagram Auto-Repair: Added automatic syntax repair in `MermaidBlock` to auto-quote unquoted node labels with parentheses, slashes, and special characters, and convert non-breaking hyphens to prevent parser syntax errors
- Batch Search Diagram Rendering: Added full Markdown and Mermaid diagram visualization in Batch Search note card previews

## [1.1.1]

### Improved

- Batch Search Concurrency & Queueing: Introduced adaptive worker pool managing concurrent executions for cloud APIs while serializing local model runs to prevent VRAM contention
- Memory Management & Lifecycle: Implemented proactive session cleanup and browser recycling after high-volume page crawling to eliminate memory growth
- Queue Resilience: Added non-destructive re-import and smart state preservation for batch query processing
- Model Providers: Added support for local Lemonade hardware instances and remote Ollama Cloud integration, with dynamic OpenAI model discovery
- Security Enhancements: Reinforced SSRF network boundary validation and scheme protections across hybrid local and cloud model provider endpoints

## [1.1.0]

### Added

- Deep Research Agent with recursive query decomposition, autonomous exploration depth and breadth controls, and comprehensive synthesis reports
- Model Context Protocol (MCP) dynamic client supporting SSE and stdio transports, tool discovery, runtime execution, and telemetry logging
- Dedicated MCP Docker container and stdio-to-HTTP bridge for isolated execution of MCP servers
- Presenton MCP integration and AI presentation workflows directly accessible from the Scratchpad canvas
- Batch Search module supporting CSV query processing, parallel execution queues, streaming progress indicators, and multi-format exports
- Pluggable advanced scraper engine architecture with native Firecrawl and Crawl4AI integrations
- Highly customizable PDF export engine with branding styles, corporate headers and footers, and custom color themes
- Multi-theme visual engine supporting Modern and Retro aesthetic styles with full localization across 12 languages
- Waypoint Cron webhooks enabling proactive scheduled workspace research and external event triggers
- Automated GitHub Pages continuous documentation deployment pipeline powered by Material for MkDocs

## [1.0.2]

### Fixed

- Fixed internal server error (500) on Docker deployments with local data volumes by fixing permission handling and directory initialization
- Fixed session cookie rejection over HTTP deployments by dynamically checking connection security (RFC 6265bis compliance)
- Fixed session handling in single-user onboarding to automatically authenticate admin users upon completing setup
- Fixed Ollama model listing timeout and request blocking during response generation
- Added Docker host-gateway mapping to enable connectivity with local host LLM instances
- Improved resiliency across all model providers with safe fallback handling for uninitialized configurations

## [1.0.1]

### Added

- Mermaid diagram rendering support in message renderer
- Callout block formatting and visualization for AI messages
- Architecture documentation for search and response optimizations

### Changed

- Refactored print export utilities into dedicated modules
- Optimized web scraper and search researcher actions

### Fixed

- Fixed chat state reset and new chat ID generation on starting a new chat
- Updated documentation to point to the published Docker Hub image

## [1.0.0] — Independent release

Vane-Community v1.0.0 marks the start of independent development, forked from
[Vane](https://github.com/ItzCrazyKns/Vane) **v1.12.2** by [ItzCrazyKns](https://github.com/ItzCrazyKns)
(upstream commit `7dc5d08`, 2026-04-11). Versioning restarts at `1.0.0` to reflect
this project's own release history going forward; it does not indicate feature
parity with, or a downgrade from, upstream `v1.12.2`.

Everything below was built on top of that base and is maintained independently
from this point on.

### Added

- Multiuser authentication with session management, RBAC, and rate-limited login/logout
- Waypoints — custom system instructions and per-chat context management
- Background cron job scheduling with API management and UI
- API key management system with playground, rate limiting, and usage tracking
- Dynamic SearXNG engine management with an encrypted API key vault
- Quality Mode configurable token budget limits
- Model task queue for VRAM-aware sequential local model execution
- Model telemetry and statistics dashboard (token usage, latency)
- Scratchpad module — document management, versioning, AI chat, templates
- AI-powered presentation generation (planning, research, slide visualization, PPTX export) — **Beta**
- Multi-language (i18n) support across the application
- Diagnostic endpoints for search and provider connectivity
- Message management: retry, edit, delete, with backend support

### Security

- SSRF protection across scraping, provider base URLs, and SearXNG configuration
  (private/metadata IP ranges, DNS-rebinding checks, protocol allowlisting)
- Middleware authentication for `/api/*` with constant-time key comparison
- Secret masking in configuration responses; write-lock when no API key is configured
- CSRF origin/referer validation and standard security headers

### Changed

- Renamed project to Vane-Community
- Redesigned sidebar navigation and UI styling
- Replaced client-side PDF export with browser-native print export
- Various robustness improvements to LLM streaming, JSON parsing, and fallback logic

See the git history for full details prior to this point.
