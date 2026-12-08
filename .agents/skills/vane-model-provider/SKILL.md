---
name: vane-model-provider
description: >-
  Enforce Vane-Community architecture for adding or updating AI chat and
  embedding model providers, including BaseModelProvider inheritance, SSRF URL
  validation, timeouts, safe JSON parsing, reasoning/thinking isolation,
  VRAM queueing fields, and stats naming.
---

# Vane Model Provider Integration

All LLM and embedding integrations must follow Vane's provider abstraction so setup wizards, model selectors, security validation, VRAM queues, and telemetry work uniformly.

## Mandatory Rules

1. **Provider Base Classes & Registry**:
   - Extend `BaseModelProvider`, `BaseLLM`, and `BaseEmbedding` from the model base modules.
   - Register the provider key in the `providers` map so `getModelProvidersUIConfigSection` exposes its metadata and config fields automatically.
   - Add a human-readable display name to `KNOWN_PROVIDER_TYPE_NAMES` in the stats tracker module.
2. **Security, SSRF & Network Resilience**:
   - Validate provider URLs using `validateProviderBaseURL` and static `parseAndValidate` helpers (cloud providers must reject private/loopback subnets; local providers may allow loopback/LAN while always blocking cloud metadata IPs and embedded credentials).
   - Apply `signal: AbortSignal.timeout(5000)` (or configurable request timeout) when fetching model lists.
   - Always check `res.ok` before parsing JSON, wrap `res.json()` in `try/catch`, and rely on `ModelRegistry`'s `sanitizeErrorMessage` so HTML responses never leak through errors.
3. **Config Fields & Secret Masking**:
   - Mark API keys and secrets with `type: 'password'` so `ConfigManager` encrypts them in `CredentialVault` and masks them with `MASKED_SECRET` in API responses.
   - For local providers (`ollama`, `lmstudio`, etc.), provide sensible Docker-friendly defaults (such as `host.docker.internal` fallback hints) and include the `queueEnabled` (`type: 'switch'`) configuration field for VRAM queue control.
4. **Reasoning & Thinking Process Isolation**:
   - For reasoning-capable models (such as `reasoningModels` lists or API reasoning fields), isolate thinking/reasoning tokens cleanly from final answer content and structured JSON output parsing (`parseAndValidateObject`).

## Verification Steps

- Verify `getModelList()` handles unreachable hosts and non-JSON HTML error pages gracefully without exposing raw HTML.
- Verify secrets are encrypted at rest and masked in provider CRUD responses.
- Run `npx tsc --noEmit` and `yarn build`.
