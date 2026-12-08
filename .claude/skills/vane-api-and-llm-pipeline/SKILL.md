---
name: vane-api-and-llm-pipeline
description: >-
  Enforce Vane-Community patterns for Next.js API route handlers, Zod request
  validation, ProviderQueueManager VRAM scheduling, model access/token limits,
  LLM metrics telemetry, and request abort handling. Use when creating or
  modifying API routes, chat/search pipelines, crons, or LLM invocations.
---

# Vane API Routes & LLM Pipeline

All server endpoints and LLM orchestration flows must follow Vane's standardized runtime, validation, queueing, quota, and telemetry architecture.

## Mandatory Rules

1. **Route Handler Configuration & Validation**:
   - Export `export const runtime = 'nodejs';` and `export const dynamic = 'force-dynamic';` for routes accessing SQLite, filesystem, streams, or local providers.
   - Validate all incoming JSON request bodies with `zod` (`safeParse`) and return structured `400` responses without leaking stack traces.
   - Respect `setupComplete` and `proxy` rules when adding new routes (if adding an admin-only route prefix, ensure `proxy` guards it appropriately).
2. **Model Access & Token Quotas**:
   - Resolve the caller with `resolveRequestUser(req)`.
   - Before invoking an LLM or embedding model, verify `canAccessProvider(user, providerId)` and `canAccessModel(user, providerId, modelKey)`.
   - Enforce rolling usage limits via `checkTokenUsage(user)` (5h, 24h, weekly, monthly, per-request, and quality-mode budgets) and reject exceeded requests cleanly with HTTP `429` or clear error payloads.
3. **VRAM-Aware Queue Scheduling**:
   - Wrap local LLM/embedding executions (`ollama`, `lmstudio`) with `providerQueueManager.enqueue(...)` so concurrent chat, search, cron, and playground requests do not overload GPU/VRAM or cause model thrashing.
   - Propagate `req.signal` / `AbortController` into queued tasks and model SDK calls so client disconnects immediately cancel pending or active work.
   - For SSE streaming endpoints, emit `queueStatus` events while queued and handle stream cancellation cleanly.
4. **Telemetry & Stats Recording**:
   - Record every LLM execution (both success and error, including `step`, `source`, `providerId`, `modelKey`, `durationMs`, token counts, and `userId`/`apiKeyId`) using `recordLlmMetric` from the stats tracker so the statistics dashboard and quota windows stay accurate.

## Verification Steps

- Confirm `zod` validation handles malformed/missing fields and oversized inputs.
- Confirm local provider calls route through `providerQueueManager` and pass `AbortSignal`.
- Confirm `recordLlmMetric` executes in both success and failure paths without throwing unhandled rejections.
- Run `npx tsc --noEmit` and `yarn build`.
