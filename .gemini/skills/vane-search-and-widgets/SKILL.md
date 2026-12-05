---
name: vane-search-and-widgets
description: >-
  Enforce Vane-Community patterns for researcher actions, search sources,
  parallel widgets, SearXNG queries, and beta feature flags. Use when adding or
  modifying search actions, widgets, scrapers, or experimental toggles.
---

# Vane Search Actions, Widgets & Beta Flags

Vane's search pipeline separates intent classification, parallel research actions, parallel structured widgets, and citation-grounded response writing.

## Mandatory Rules

1. **Researcher Actions (`ActionRegistry`)**:
   - Implement new research capabilities as modular actions registered in `ActionRegistry`.
   - Every action that fetches external URLs or invokes Playwright/advanced scrapers must call `validateUrlForSSRF` first; on rejection, return a policy-error result immediately without launching a browser, emitting fake reading steps, or passing fetched data to LLM prompts.
   - Record scraper extraction telemetry where applicable without leaking internal error HTML.
2. **SearXNG Integration**:
   - Always resolve SearXNG URLs through `getSearxngURL()` and re-validate via `validateSearxngURL` before every request.
   - Parse SearXNG JSON defensively without exposing raw response bodies on malformed replies.
3. **Parallel Widgets**:
   - Register backend widget logic in the widgets executor/registry and pair it with a UI card in the Widgets `Renderer`.
   - Wrap widget evaluation (e.g., math or external market/weather APIs) in `try/catch`, validate external widget endpoints against SSRF, and never use `eval`, `new Function`, or unsafe dynamic code execution.
4. **Beta Feature Flags**:
   - Gate experimental capabilities behind `beta.*` flags registered in `ALLOWED_CONFIG_KEYS` (server) and `clientRegistry` (client), using `typeof window !== 'undefined'` guards and `client-config-changed` events.

## Verification Steps

- Test blocked/private URLs against any new action or widget fetcher to confirm SSRF rejection.
- Confirm new widgets render cleanly in both light/dark themes and degrade gracefully on API errors.
- Run `npx tsc --noEmit` and `yarn build`.
