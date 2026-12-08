---
name: vane-docker-and-mcp
description: >-
  Enforce Vane-Community rules for Model Context Protocol (MCP) server/client
  security, subprocess lifecycle cleanup, Next.js standalone bundling, and
  multi-variant Docker compatibility (full, slim, mcp). Use when editing MCP
  handlers, external server connectors, Next.js config, or Dockerfiles.
---

# Vane Docker & MCP Compatibility

Vane-Community ships as a standalone Next.js build and three Docker variants (full with bundled SearXNG, slim with external SearXNG, and standalone MCP server).

## Mandatory Rules

1. **MCP Server (`EXPOSED_MCP_TOOLS` & `handleMCPRequest`)**:
   - Keep JSON-RPC 2.0 request/response handling strictly typed and validated.
   - Any exposed MCP tool performing web search or page scraping (`search_web`, `scrape_page`, `deep_research`) must reuse Vane's SSRF-protected SearXNG and Playwright scraper layers—never raw unvalidated `fetch`.
   - Maintain compatibility with both HTTP endpoint aliases configured in Next.js `rewrites` and stdio bridge mode.
2. **MCP Client (`MCPClientManager`)**:
   - Validate remote SSE/HTTP MCP server URLs via `validateUrlForSSRF` before connecting.
   - Clean up spawned stdio child processes deterministically on disconnect (`SIGTERM`), clear request timeouts, and log execution events via `recordMcpLog` without exposing secrets.
   - Never pass unsanitized user prompt input into stdio command arguments.
3. **Next.js Standalone & Native Modules**:
   - Keep `output: 'standalone'` compatibility in Next.js config: native/heavy Node packages (`pdf-parse`, `playwright`, `officeparser`, `file-type`, `undici`) must stay in `serverExternalPackages`, and platform binaries (such as `@napi-rs/canvas`) in `outputFileTracingIncludes`.
   - Respect `DATA_DIR` environment variable everywhere files or SQLite databases are stored so Docker volume mounts work cleanly.
   - Preserve first-run usability in Docker: never block access before `setupComplete` is true, and support container-friendly local provider URLs (`host.docker.internal`).

## Verification Steps

- Verify `yarn build` produces a valid standalone output without native-module bundling errors.
- Review any MCP transport or Docker changes against SSRF and `DATA_DIR` persistence rules.
- Run `npx tsc --noEmit`.
