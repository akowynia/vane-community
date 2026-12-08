---
name: vane-security-guardrails
description: >-
  Enforce Vane-Community security architecture across API routes, proxy
  middleware, SSRF validation, CredentialVault encryption, RBAC ownership,
  config allowlists, error sanitization, and Markdown XSS prevention. Use when
  touching auth, network requests, config, providers, scraping, MCP, or APIs.
---

# Vane Security Guardrails

Vane-Community follows a defense-in-depth, zero-secret-leak security model. Every change touching network I/O, authentication, configuration, or user/LLM inputs must preserve all invariants below.

## Mandatory Rules

1. **Authentication, Proxy & RBAC**:
   - Keep `proxy` middleware rules intact for `setupComplete`, `single` vs `multi` `instanceMode`, `exposeToNetwork`, `trustedProxies` anti-spoofing, `constantTimeCompare`, security headers, and sensitive admin route guards.
   - In every API route handler, call `resolveRequestUser(req)`.
   - Never treat `user === null` as an administrator when `instanceMode === 'multi'`.
   - Enforce role checks (`admin`, `member`, `guest`) and resource ownership (`entity.userId === user.id || user.role === 'admin'`).
   - For deletion endpoints, always use `requireDeleteActor` and `canDeleteOwnedEntity` (unowned/shared entities with `null` `userId` may only be deleted by admins in multi-user mode).
2. **SSRF & DNS-Rebinding Protection**:
   - Validate all external URLs from users, prompts, or LLM tool calls with `validateUrlForSSRF` before fetching or launching Playwright.
   - Validate SearXNG URLs with `validateSearxngURL` both on config save and before every fetch.
   - Validate AI provider URLs with `validateProviderBaseURL(url, providerType)` (only local provider categories may access loopback/LAN; cloud metadata IPs like `169.254.169.254`, `100.100.100.200`, `fd00:ec2::254`, embedded `user:pass@`, and non-HTTP schemes are always blocked).
   - Never bypass Playwright's `page.route` interception filter in the scraper.
3. **Secrets & Credential Vault**:
   - Store sensitive credentials encrypted via `CredentialVault` (`enc:v1:...` AES-256-GCM).
   - Never return raw secrets (`apiKey`, `secret`, `token`, `password`, `credentials`, `auth`) to the browser or API callers; always return `getSanitizedConfig()` / `MASKED_SECRET` (`••••••••`).
   - Preserve existing stored secrets when an update sends `MASKED_SECRET`.
   - Never read, log, or embed `vault.key`, `config.json`, or `.env` values in errors or responses.
4. **Config Allowlist & Prototype Pollution Prevention**:
   - Only permit configuration updates for keys explicitly listed in `ALLOWED_CONFIG_KEYS`.
   - Reject `__proto__`, `constructor`, and `prototype` at every nesting level.
   - Never allow modifying `modelProviders` through the general `config` endpoint; use dedicated `providers` endpoints.
5. **No Error Leakage or Unsafe Evaluation**:
   - Sanitize external/provider error messages via `sanitizeErrorMessage` so internal HTML (`<!DOCTYPE`, `<html>`) or long body snippets cannot leak through `SyntaxError` messages.
   - Escape raw `<` outside code spans in rendered Markdown with `escapeRawHtmlOutsideCode`.
   - Never introduce `eval`, `new Function`, `vm.runInContext`, or shell string interpolation (`exec` with untrusted input).

## Verification Steps

- Audit all new `fetch`, scraper, webhook, or SSE calls for SSRF validation and `AbortSignal.timeout`.
- Audit all new API routes for `resolveRequestUser`, role/ownership checks, and masked secret handling.
- Run `npx tsc --noEmit` and `yarn build` after changes.
