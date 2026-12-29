<p align="center">
  <img src="electron/icon.png" alt="Vane-Community Logo" width="84" />
</p>

<h1 align="center">Vane-Community</h1>

<p align="center">
  Private, self-hosted AI answering engine (independent continuation of <a href="https://github.com/ItzCrazyKns/Vane">Vane</a> v1.12.2) with local LLMs (Ollama), SearXNG, multi-user RBAC, SSRF hardening, a standalone MCP server, and a native desktop app.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT" /></a>
  <a href="https://hub.docker.com/r/akowynia/vane-community"><img src="https://img.shields.io/docker/pulls/akowynia/vane-community.svg" alt="Docker Pulls" /></a>
  <a href="https://github.com/akowynia/vane-community/releases"><img src="https://img.shields.io/github/v/release/akowynia/vane-community" alt="Latest Release" /></a>
  <a href="#using-vane-as-a-standalone-model-context-protocol-mcp-server"><img src="https://img.shields.io/badge/MCP-stdio%20%2B%20HTTP%2FSSE-blue.svg" alt="MCP Server" /></a>
  <a href="docs/architecture/LOCALIZATION.md"><img src="https://img.shields.io/badge/i18n-12%20Languages-green.svg" alt="12 Languages" /></a>
</p>

> Independent continuation based on [Vane](https://github.com/ItzCrazyKns/Vane) v1.12.2 by [ItzCrazyKns](https://github.com/ItzCrazyKns). Maintained since v1.0.0 by [akowynia](https://github.com/akowynia) ([lowcyai.pl](https://lowcyai.pl)) and contributors. See [CHANGELOG.md](CHANGELOG.md) and the [Official Documentation](https://akowynia.github.io/vane-community/).

<!-- TODO: Paste GitHub-hosted 45s demo MP4 here (Waypoints + Scratchpad + MCP + RBAC) -->

![Vane-Community main chat screen](.assets/screenshot-main.png)

## Why Vane-Community?

| Capability                               | Vane-Community                                                                     | Upstream Vane (v1.12.2) | Open WebUI                         | Perplexity                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------- | ---------------------------------- | -------------------------------- |
| OSI MIT License                          | ✅ MIT                                                                             | ✅ MIT                  | ⚠️ Custom license¹                 | ❌ Proprietary SaaS              |
| Built-in RBAC & SSRF hardening           | ✅ Multi-user RBAC, token quotas, AES-256-GCM vault, SSRF/DNS-rebinding defenses   | ❌ Single-user focus    | ⚠️ RBAC built-in; general chat UI  | ➖ Managed cloud                 |
| Docker-free Desktop App (Beta)           | ✅ macOS, Windows, Linux (Full with embedded SearXNG or Slim)                      | ❌ Web / Docker         | ❌ Web / Docker / Python           | ✅ Native apps (cloud-dependent) |
| Standalone MCP Server (stdio + HTTP/SSE) | ✅ Dedicated image & dual transport (`search_web`, `scrape_page`, `deep_research`) | ❌ Not included         | ⚠️ MCP client / tool-server bridge | ⚠️ API-based integrations        |
| Waypoints & Scratchpad                   | ✅ Persistent spaces with crons + versioned canvas workspace                       | ❌ Not included         | ⚠️ Workspaces & Artifacts          | ⚠️ Spaces & Pages (cloud-only)   |
| i18n 12 languages                        | ✅ Live switching across 12 languages (incl. Setup Wizard)                         | ❌ English only         | ✅ Multi-language                  | ✅ Multi-language                |

<sub>¹ Open WebUI uses a custom license with branding conditions for deployments exceeding 50 users.</sub>

## Quick Start

```bash
docker run -d \
  -p 3000:3000 \
  -p 8080:8080 \
  -v vane-community-data:/home/vane-community/data \
  --name vane-community \
  akowynia/vane-community:latest
```

Open **http://localhost:3000** to run the Setup Wizard. Looking for the [Slim image (external SearXNG)](#using-vane-community-with-your-own-external-searxng-instance), [Standalone MCP Server](#using-vane-as-a-standalone-model-context-protocol-mcp-server), or [Desktop App (Beta)](#desktop-application-beta--macos-windows--linux)? See [Installation](#-installation) below.

## Current Limitations / Beta Notes

- **Desktop App (Beta) & unsigned binaries**: macOS, Windows, and Linux installers are in Beta and not yet notarized/code-signed (Gatekeeper/SmartScreen prompts on first launch; `.deb` is recommended on Ubuntu 24.04+ for AppArmor). Docker remains recommended for production and multi-user deployments.
- **Public search-engine rate limiting on VPS hosts**: Upstream engines queried via SearXNG (e.g., DuckDuckGo, Brave, Yahoo) may trigger CAPTCHAs or HTTP 429 limits from datacenter IPs. Disable affected engines in **Settings → Search** or configure official search API keys (Brave, Google, Bing, Mojeek, PubMed) stored in the encrypted vault.
- **Memory and context limits with small local LLMs**: Deep research (`Quality` mode) and lengthy scraped pages can exceed small context windows (4k–8k tokens) or VRAM budgets on modest GPUs. Use `Speed` or `Balanced` mode, tune `Quality Mode` token budgets in **Access Control**, or use models supporting 16k+ context.
- **AI Presentations (Beta)**: Slide deck generation from Scratchpad is in Beta and may require external Presenton integration for extended layouts.

---

## ✨ Core Features

🤖 **Support for all major AI providers** - Use local LLMs through Ollama or connect to OpenAI, Anthropic Claude, Google Gemini, Groq, and more. Mix and match models based on your needs.

⚡ **Smart search modes** - Choose Speed Mode when you need quick answers, Balanced Mode for everyday searches, or Quality Mode for deep research.

🧭 **Pick your sources** - Search the web, discussions, or academic papers.

🧩 **Widgets** - Helpful UI cards that show up when relevant, like weather, calculations, stock prices, and other quick lookups.

🔍 **Web search powered by SearXNG** - Access multiple search engines while keeping your identity private.

📷 **Image and video search** - Find visual content alongside text results. Search isn't limited to just articles anymore.

📄 **File uploads** - Upload documents and ask questions about them. PDFs, text files, images - Vane-Community understands them all.

🌐 **Search specific domains** - Limit your search to specific websites when you know where to look. Perfect for technical documentation or research papers.

💡 **Smart suggestions** - Get intelligent search suggestions as you type, helping you formulate better queries.

📚 **Discover** - Browse interesting articles and trending content throughout the day. Stay informed without even searching.

🕒 **Search history** - Every search is saved locally so you can revisit your discoveries anytime. Your research is never lost.

---

## 🆕 What's New Since v1.12.2

Vane-Community v1.0.0 adds a substantial set of new capabilities on top of the base it was forked from. Full details for each are in [docs/architecture](docs/architecture/README.md); a complete list of changes is in [CHANGELOG.md](CHANGELOG.md).

👥 **Multi-user accounts & access control** - Add multiple accounts with role-based permissions (admin/member), per-user and per-guest token limits (5h/daily/weekly/monthly), and control which providers and models each user can access. See [Roles, Vault & Multi-user Security](docs/architecture/ROLES_VAULT_AND_MULTIUSER.md).

🧭 **Waypoints** - Persistent, personalized spaces with their own custom system instructions and context, so you can keep a focused assistant for a specific project or topic. See [Waypoints](docs/architecture/WAYPOINTS.md).

⏰ **Waypoint Crons** - Schedule recurring research and refresh jobs inside a Waypoint, so it stays up to date on its own. See [Waypoint Crons](docs/architecture/WAYPOINT_CRONS.md).

📝 **Scratchpad** - An AI-assisted canvas/notes workspace (similar to ChatGPT Canvas or Claude Artifacts) with document versioning, templates, and an integrated research chat. See [Scratchpad](docs/architecture/SCRATCHPAD.md).

🎬 **AI Presentations** _(Beta)_ - Generate slide decks straight from the Scratchpad: the assistant interviews you, researches the web, plans the deck, and exports a ready-to-use PPTX file with charts and images. See [AI Presentation Generator](docs/architecture/PRESENTATIONS.md).

🔑 **API Access & Developer Playground** - Issue scoped API keys with rate limiting and usage tracking, and try requests directly from an in-app playground. See [API Access & Developer Playground](docs/architecture/API_ACCESS_AND_PLAYGROUND.md).

📊 **Model Statistics** - A telemetry dashboard tracking token usage and latency per model, so you can see what your setup actually costs. See [Model Statistics & Telemetry](docs/architecture/MODEL_STATISTICS.md).

🧵 **Model task queue** - Smarter scheduling for local providers (Ollama, LM Studio) that avoids unnecessary VRAM reloads when switching between models. See [Model Task Queue & Model-Aware Scheduling](docs/architecture/PROVIDER_QUEUE_AND_MODEL_SCHEDULING.md).

🎛️ **Quality Mode token budgets** - Configurable limits for deep-research mode, so long research sessions stay predictable. See [Quality Mode Optimizations](docs/architecture/QUALITY_MODE_OPTIMIZATIONS.md).

🔎 **Dynamic SearXNG engine management** - Enable/disable search engines and manage their API keys (Brave, Bing, Google, Mojeek, PubMed) from the UI, backed by an encrypted credential vault. See [Search Engines Configuration & API Keys](docs/architecture/SEARCH_ENGINES_CONFIG.md).

🔒 **Hardened security** - SSRF protection (including DNS-rebinding and cloud metadata defenses), constant-time API key checks, CSRF origin validation, and automatic secret masking in API responses. See [Security Architecture](docs/architecture/SECURITY.md).

🖥️ **Desktop App** _(Beta)_ - Standalone native desktop application for macOS, Windows, and Linux (`full` with bundled SearXNG or `slim` for external SearXNG) — no Docker required. Currently in **Beta**. See [Desktop Application Architecture](docs/architecture/DESKTOP_APPLICATION_ARCHITECTURE.md).

🌍 **Full internationalization** - The entire app, including the setup wizard, is available in 12 languages. See [Localization System](docs/architecture/LOCALIZATION.md).

---

## 📸 Screenshots

|                                                                                                                              |                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| ![Scratchpad workspace](.assets/screenshot-scratchpad.png) **Scratchpad** - notes, versioning, and AI research side by side. | ![AI Presentation generator](.assets/screenshot-presentations.png) **AI Presentations** _(Beta)_ - from a topic to a finished slide deck. |
| ![Waypoints](.assets/screenshot-waypoints.png) **Waypoints** - personalized spaces with their own instructions and context.  | ![Access control panel](.assets/screenshot-access-control.png) **Access Control** - manage users, roles, and usage limits.                |
| ![API Playground](.assets/screenshot-api-playground.png) **API Playground** - try the REST API without leaving the app.      | ![Model Statistics](.assets/screenshot-model-statistics.png) **Model Statistics** - token usage and latency at a glance.                  |

---

## 📦 Installation

There are 3 ways of running Vane-Community: with Docker (recommended for production and servers), with the standalone Desktop App _(Beta)_, or directly from source without Docker.

### Getting Started with Docker (Recommended)

Pull and run the pre-built image from [Docker Hub](https://hub.docker.com/r/akowynia/vane-community) — includes the bundled SearXNG search engine:

```bash
docker run -d \
  -p 3000:3000 \
  -p 8080:8080 \
  -v vane-community-data:/home/vane-community/data \
  --name vane-community \
  akowynia/vane-community:latest
```

Once running, open your browser and navigate to **http://localhost:3000** to complete the initial setup.

#### Using Vane-Community with Your Own External SearXNG Instance

If you already have SearXNG running externally, use the lightweight `slim` variant instead:

```bash
docker run -d \
  -p 3000:3000 \
  -e SEARXNG_API_URL=http://your-searxng-url:8080 \
  -v vane-community-data:/home/vane-community/data \
  --name vane-community \
  akowynia/vane-community:slim-latest
```

**Important**: Make sure your external SearXNG instance has:

- JSON format enabled in settings (`formats: [html, json]`)
- Wolfram Alpha search engine enabled

#### Using Vane as a Standalone Model Context Protocol (MCP) Server

You can also run Vane as a dedicated, standalone **MCP Server** for Claude Desktop, Cursor, or any external AI assistant.

**Connecting with Claude Desktop / Cursor (stdio):**

```json
{
  "mcpServers": {
    "vane": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "SEARXNG_API_URL=http://host.docker.internal:8080",
        "akowynia/vane-community:mcp-latest"
      ]
    }
  }
}
```

**Running as an HTTP / SSE Server:**

```bash
docker run -d \
  -p 3000:3000 \
  -e SEARXNG_API_URL=http://your-searxng-url:8080 \
  --name vane-mcp \
  akowynia/vane-community:mcp-latest
```

The endpoint will be available at `http://localhost:3000/api/mcp` (or `http://localhost:3000/mcp`).

#### Building From Source Instead

Prefer to build the image yourself, e.g. after modifying the code?

```bash
# Full variant (bundled SearXNG)
docker build -t vane-community .

# Slim variant (bring your own SearXNG)
docker build -f Dockerfile.slim -t vane-community:slim .

# MCP variant (dedicated MCP server)
docker build -f Dockerfile.mcp -t vane-community:mcp .
```

Then run it the same way as above — just swap the image name in `docker run` for your local tag (`vane-community`, `vane-community:slim`, or `vane-community:mcp`).

---

### Desktop Application _(Beta)_ — macOS, Windows & Linux

> [!WARNING]
> **Beta Notice:** The native Desktop Application is currently in **Beta**. While core search, chat, local models, and embedded SearXNG work end-to-end, you may still encounter occasional platform-specific quirks. For production or multi-user server deployments, Docker remains the recommended option.

Download the installers from the [GitHub Releases](https://github.com/akowynia/vane-community/releases) page:

- **Full Edition** (recommended for standalone desktop use): Includes an embedded Python 3.12 + SearXNG runtime — works out of the box without Docker.
  - macOS: `.dmg` / `.zip` (`arm64` Apple Silicon & `x64` Intel)
  - Windows: `-setup-x64.exe` installer and `-portable-x64.exe` (`x64`)
  - Linux: `.AppImage`, `.deb`, and `.tar.gz` (`x64` & `arm64`)
- **Slim Edition**: Lightweight desktop package without bundled SearXNG — connect it to your existing external or Docker SearXNG instance in **Settings → Search**.

**First-launch notes:** Beta installers are not yet notarized/code-signed. On macOS, you may need to right-click the app → **Open** (or allow it in _System Settings → Privacy & Security_); on Windows, click **More info → Run anyway** if SmartScreen prompts. On Linux, mark `.AppImage` files executable (`chmod +x`) before launching; on Ubuntu 24.04+ and Debian-based distributions, prefer the `.deb` package because it installs the AppArmor profile required for the Chromium sandbox. If `libfuse2` is not installed, launch the AppImage with `--appimage-extract-and-run`.

---

### Non-Docker Installation

1. Install SearXNG and allow `JSON` format in the SearXNG settings. Make sure Wolfram Alpha search engine is also enabled.
2. Install dependencies:

   ```bash
   yarn install
   ```

3. Build the application:

   ```bash
   yarn build
   ```

4. Start the application:

   ```bash
   yarn start
   ```

5. Open your browser and navigate to **http://localhost:3000** to complete the setup and configure your settings (API keys, models, SearXNG URL, etc.).

---

### 🔧 Troubleshooting

#### Local OpenAI-API-Compliant Servers

If Vane-Community tells you that you haven't configured any chat model providers, ensure that:

1. Your server is running on `0.0.0.0` (not `127.0.0.1`) and on the same port configured in the API URL.
2. You have specified the correct model name loaded by your local LLM server.
3. You have specified the correct API key (or non-empty placeholder if not required).

#### Ollama Connection Errors

If you encounter connection errors with Ollama:

1. **Check your Ollama API URL:** Ensure that the API URL is correctly set in the settings menu.
2. **Update API URL based on OS:**
   - **Windows / Mac (Docker):** Use `http://host.docker.internal:11434`
   - **Linux (Docker):** Use `http://<private_ip_of_host>:11434`
3. **Linux Users - Expose Ollama to Network:**
   - In `/etc/systemd/system/ollama.service`, add `Environment="OLLAMA_HOST=0.0.0.0:11434"`.
   - Run `systemctl daemon-reload && systemctl restart ollama`.

---

## 🔍 Using as a Default Search Engine

To use Vane-Community directly from your browser's address/search bar:

1. Open your browser's settings -> Search Engines.
2. Add a new search engine with query URL: `http://localhost:3000/?q=%s`.
3. Set as default or assign a shortcut keyword.

---

## 💻 API Documentation

Vane-Community provides a full REST API for programmatic search and answering:

- See the complete [Search API Documentation](docs/API/SEARCH.md).

---

## 🤝 Contribution

Vane-Community is developed independently and in the open. Contributions, bug reports, and suggestions are welcome! Please check out [CONTRIBUTING.md](CONTRIBUTING.md) for development workflows, [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.
