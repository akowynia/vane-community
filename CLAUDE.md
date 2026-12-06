<!-- Generated from AGENTS.md via yarn skills:sync. Do not edit manually. -->

# Vane-Community Agent Instructions

You are working on **Vane-Community**, a privacy-focused, local-first AI answering engine, deep research platform, and MCP server built with Next.js (App Router), TypeScript, Tailwind CSS, SQLite (Drizzle ORM + `better-sqlite3`), Playwright, and SearXNG.

## Non-Negotiable Repository Rules

1. **Explore before editing**: Inspect existing modules, types, and architecture documentation before proposing or writing changes. Follow existing abstractions rather than inventing parallel patterns.
2. **Never leak secrets or read secret stores**: Never read, print, commit, or expose `.env`, `vault.key`, `config.json`, raw API keys, session tokens, or password hashes. Use `CredentialVault` for storage and `MASKED_SECRET` for API responses.
3. **Zero-trust security & SSRF protection**:
   - Every user- or LLM-supplied URL (scraper, webhook, MCP SSE/HTTP, SearXNG, provider `baseURL`) must pass through the SSRF validation helpers (`validateUrlForSSRF`, `validateProviderBaseURL`, or `validateSearxngURL`).
   - Every API route must respect `proxy` authentication, `instanceMode` (`single` vs `multi`), `resolveRequestUser`, resource ownership checks, and `ALLOWED_CONFIG_KEYS` (prototype pollution protection).
4. **Build-safe SQLite & migrations**:
   - Never run DB initialization or schema auto-migrations during Next.js production build phase (`NEXT_PHASE === PHASE_PRODUCTION_BUILD` / `isBuildPhase`).
   - Keep Drizzle schema, migration setup, and idempotent startup migrations synchronized. Chunk SQLite `IN` queries using `chunkIds`.
5. **Respect VRAM scheduling & usage accounting**:
   - Local provider calls (`ollama`, `lmstudio`) must go through `providerQueueManager`.
   - Enforce `canAccessProvider`, `canAccessModel`, and `checkTokenUsage`, and record metrics via `recordLlmMetric`.
6. **Strict 12-language i18n**:
   - Never hardcode user-facing UI strings in React components. Use `useTranslation()` and keep all 12 locale dictionaries (`en`, `pl`, `es`, `de`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`) in sync with `Translations`.
7. **Code & documentation quality**:
   - Keep code comments and identifiers in English.
   - Validate inputs with `zod`, preserve existing docstrings/comments unrelated to your change, and update architecture docs and MkDocs navigation when adding features.
8. **Mandatory verification gate before finishing**:
   - Run `npx tsc --noEmit`, `yarn lint`, `yarn build`, and `npm run format:write` (Prettier).
   - If you edited agent instructions or skills, run `yarn skills:sync` and `yarn skills:check`.
   - If you edited documentation or MkDocs config, run `mkdocs build --strict`.

## Workspace Skills (Load On Demand)

Activate the matching skill before designing or editing code in that domain:

- **`vane-pr-verification`**: Final verification checks, formatting, MkDocs strict build, and skill synchronization.
- **`vane-security-guardrails`**: Auth boundaries, RBAC, SSRF defenses, CredentialVault, config allowlists, error sanitization, and Markdown escaping.
- **`vane-api-and-llm-pipeline`**: API route handlers, `zod` schemas, `providerQueueManager`, token quotas, metrics tracking, and abort handling.
- **`vane-sqlite-and-build-safety`**: Drizzle schema, startup auto-migrations, `isBuildPhase` build-race protection, and SQLite query chunking.
- **`vane-i18n-sync`**: `useTranslation` usage, `Translations` interface updates, and synchronizing all 12 locales.
- **`vane-model-provider`**: Adding or modifying LLM and embedding providers, timeout/JSON guards, reasoning isolation, and provider UI fields.
- **`vane-search-and-widgets`**: Researcher actions (`ActionRegistry`), search widgets, and `beta.*` feature flags.
- **`vane-ui-and-auth-state`**: Client state (`clientRegistry`), `401`/`403` error resilience, App Router navigation, and multi-theme support.
- **`vane-docker-and-mcp`**: MCP server/client integrations, subprocess lifecycle, and Next.js `standalone` + multi-variant Docker compatibility.
