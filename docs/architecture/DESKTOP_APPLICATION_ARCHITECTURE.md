# Desktop Application Architecture (macOS & Windows)

## 1. Executive Summary & Architectural Motivation

Vane-Community has historically operated as a containerized solution packaged via Docker. While Docker provides consistent runtime environments for multi-tier microservices (Next.js, Python SearXNG, Playwright, and local scraper containers), desktop end-users on macOS and Windows face friction:
- Requirement to install and keep Docker Desktop running.
- High memory and CPU overhead caused by virtualized Linux kernels (especially on Windows WSL2 and macOS Hypervisor).
- Complex volume binding and host-gateway networking configurations.
- Absence of native OS features such as dock/taskbar badges, system tray controls, native notifications, and automatic background updates.

This architecture defines the blueprint for transforming Vane-Community into a first-class, standalone native desktop application for macOS and Windows, while preserving the existing container distribution pipeline for server and self-hosted environments.

---

## 2. Technology Selection & Architectural Evaluation

Three primary desktop paradigms were evaluated for bundling Next.js and its server-side ecosystem:

| Criteria | Approach A: Electron | Approach B: Tauri (v2) | Approach C: Native Webview / PWA Launcher |
| :--- | :--- | :--- | :--- |
| **Next.js Standalone Compatibility** | **Native** (First-class Node.js runtime) | Complex (Requires bundling Node.js as external sidecar) | Limited (Depends on host browser & separate server) |
| **Native C++ Addons (`better-sqlite3`, Canvas)** | **Full** (Prebuilds & ABI compilation supported) | High complexity (Must bridge SQLite via Rust IPC) | None (Requires user to install Node.js runtime) |
| **Streaming & SSE Support** | **Zero-latency** local loopback streaming | Complex serialization over Rust IPC boundary | Native via browser network stack |
| **Operating System Integration** | **Comprehensive** (Tray, Dock, Menus, Keychain, DPAPI) | Comprehensive (Tray, Menus, OS storage) | Minimal / Browser-level only |
| **Distribution Footprint** | ~120-150 MB installer | ~60-80 MB (with Node sidecar) | ~10-20 MB |
| **Implementation Risk** | **Low** (Proven for Next.js fullstack apps) | High (Cross-platform Node sidecar lifecycle) | High (Poor UX, dependency on external runtime) |

### Selected Framework: Electron with Next.js Standalone Engine

Electron is selected as the primary desktop framework because:
1. Vane-Community relies heavily on server-side Next.js route handlers, Server-Sent Events (SSE) streaming for real-time AI responses, and native C++ modules (`better-sqlite3`).
2. Electron natively embeds the Node.js runtime, allowing the Next.js standalone server to run in a dedicated background worker process without requiring user-installed runtimes.
3. It provides the battle-tested `safeStorage` API to protect user API keys using macOS Keychain and Windows DPAPI.

---

## 3. Multi-Process Architecture & Process Supervision

The desktop architecture adopts a decoupled three-tier process topology:

```mermaid
graph TD
    subgraph "Electron Application Sandbox"
        EMP["Electron Main Process<br/>(Process Supervisor & Native OS Bridge)"]
        Preload["Preload Script<br/>(Context Isolation & Typed IPC Bridge)"]
        Renderer["Renderer Process<br/>(Next.js Client Webview)"]
    end

    subgraph "Background Runtime"
        NSS["Next.js Standalone Server<br/>(Ephemeral Loopback 127.0.0.1:0)"]
        SQLite[("Local SQLite Database<br/>(WAL Mode in User Data)")]
    end

    subgraph "External Providers & Optional Engines"
        Ollama["Local Ollama Engine<br/>(127.0.0.1:11434)"]
        CloudLLM["Cloud AI APIs<br/>(OpenAI, Anthropic, Gemini, Groq)"]
        ExtSearch["External / Docker SearXNG<br/>(Optional Search Bridge)"]
    end

    EMP -->|"Spawn & Monitor (Heartbeat / SIGTERM)"| NSS
    EMP -->|"Manage Window & Lifecycle"| Renderer
    Renderer -->|"Secure IPC (via contextBridge)"| Preload
    Preload -->|"Async IPC Calls"| EMP
    Renderer -->|"Authenticated HTTP / SSE (x-api-key)"| NSS
    NSS -->|"Direct Disk I/O"| SQLite
    NSS -->|"Inference Requests"| Ollama
    NSS -->|"HTTPS Streaming"| CloudLLM
    NSS -->|"Search Queries"| ExtSearch
```

### 3.1. Electron Main Process (`main.js`)
- **Process Supervisor**: Spawns the Next.js standalone server using `utilityProcess` or an isolated Node child process.
- **Port Allocation**: Requests an ephemeral loopback port (`127.0.0.1:0`) from the OS network stack. This guarantees zero port collisions regardless of existing services running on port 3000.
- **Ephemeral Authentication Secret**: Generates a cryptographically strong 256-bit random token on every launch. This secret is passed to the standalone server environment and injected into the renderer session, ensuring external processes cannot access the local API.
- **Single Instance Guard**: Uses native single-instance locking to prevent duplicate instances from opening and locking the SQLite database.
- **Graceful Shutdown**: Intercepts application termination signals and flushes the SQLite Write-Ahead Log (WAL) before killing the background server.

### 3.2. Background Server Process
- Executes the compiled Next.js standalone script (`server.js`).
- Reads configuration and dynamic secrets from environment variables injected by the supervisor.
- Points database storage directly to the OS-appropriate user application data directory.

### 3.3. Electron Renderer Process
- Loads the local Next.js client URL over HTTP loopback.
- Operates with strict isolation: `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true`.
- Communicates with native OS features only through strongly-typed channels defined in the preload bridge.

---

## 4. Cross-Platform Data Storage & State Persistence

In the containerized setup, data resides in container volumes. On the desktop, files must adhere to native operating system directory conventions:

### 4.1. Directory Locations
- **macOS**: Standard Application Support directory resolved via native application path APIs.
- **Windows**: Standard Local AppData directory resolved via native application path APIs.

### 4.2. Database & Assets Architecture
- **Database (`db.sqlite`)**: Stored within the designated user data directory. The server process receives the path via the `DATA_DIR` environment variable.
- **WAL Mode Activation**: The SQLite instance executes `PRAGMA journal_mode = WAL;` and `PRAGMA synchronous = NORMAL;` to ensure durability against abrupt application termination or power loss while providing high-concurrency read/write operations.
- **Uploads & Temporary Storage**: User-uploaded documents for embedding and RAG processing are placed within an `uploads` subdirectory in the user data folder, preventing permission conflicts with read-only application bundles.

---

## 5. Search Engine & Web Scraping Decoupling

In the Docker image, SearXNG and Playwright are bundled into the Linux container. On desktop operating systems, running a full Python uWSGI SearXNG server locally introduces high complexity (especially on Windows where uWSGI is not natively supported).

The desktop architecture decouples search and scraping into three resilient layers:

1. **Native Direct Search Adapters (Zero-Dependency Default)**:
   - Built-in support for direct web search providers (Brave Search API, Tavily, DuckDuckGo, Google Search API) configured directly in the Vane UI settings without requiring a local SearXNG installation.
2. **Hybrid Local / External SearXNG Bridge**:
   - If the user has a local SearXNG instance (via Docker or remote endpoint), Vane Desktop connects via `SEARXNG_API_URL` (e.g. `http://127.0.0.1:8080`).
   - The settings panel includes a connection test and health check indicator.
3. **Resilient Two-Tier Web Scraping**:
   - **Tier 1 (Fast Native Fetch)**: Built-in HTTP extraction using Readability, JSDOM, and PDFParse requires no headless browser, executing in 100-300ms on all platforms.
   - **Tier 2 (On-Demand Browser Scraping)**: Optional Playwright Chromium download triggered only when deep dynamic DOM extraction is requested by the user, with progress feedback in the desktop UI.

---

## 6. Cybersecurity & Threat Modeling (Security Specialist Analysis)

A local web server embedded inside a desktop application introduces specific attack vectors. The following security controls are implemented:

```mermaid
graph LR
    Attacker["Malicious Website<br/>(In User Browser)"] -.->|"Drive-By CSRF / Rebinding Attack"| Blocked["Security Perimeter<br/>(Loopback + Token + CORS)"]
    Blocked -->|"403 Forbidden / Origin Rejected"| Drop["Dropped"]
    Renderer["Vane Desktop Renderer"] -->|"Valid Secret Token + Loopback Origin"| Backend["Next.js Server API"]
```

### 6.1. Protection Against Drive-By Web Attacks (CWE-346, CWE-1385)
- **Risk**: Any website visited in the user's standard web browser could attempt `fetch('http://127.0.0.1:<port>/api/...')` to exfiltrate chat history, model statistics, or API keys.
- **Mitigation**:
  1. **Strict Ephemeral Authentication**: Every API request must supply the startup session token via the `x-api-key` header or secure cookie.
  2. **Origin & Host Verification**: Next.js middleware verifies that incoming request `Host` headers strictly match the local ephemeral interface and blocks arbitrary cross-origin requests.
  3. **Ephemeral Port Allocation**: Running on dynamic high ports instead of a fixed port 3000 prevents blind port guessing.

### 6.2. OS-Level Credential Protection
- Model provider keys (OpenAI, Anthropic, Gemini, OpenRouter) and custom credentials stored on disk can be encrypted using Electron `safeStorage`:
  - **macOS**: Encrypted with hardware-backed encryption keys stored in the Apple Keychain.
  - **Windows**: Encrypted with the Windows Data Protection API (DPAPI), tied to the logged-in Windows user account.

### 6.3. Electron Renderer Hardening
- `contextIsolation = true`: Prevents renderer scripts from modifying internal Electron APIs.
- `nodeIntegration = false`: Disables Node.js access in client components.
- `webSecurity = true`: Enforces same-origin policy.
- **Navigation Guarding**: All link clicks with target `_blank` or external schemes (`http://`, `https://`) are intercepted via window open handlers and opened in the user's default OS browser via `shell.openExternal`. No arbitrary external websites are ever rendered inside the Electron application window.
- **Protocol Whitelisting**: Blocks risky protocols (`file://`, `javascript:`, `data:`, `smb:`, `powershell:`) from being invoked through user input or LLM markdown responses.

---

## 7. Edge Cases & Tester Mindset Analysis

| Edge Case | Failure Mode | Mitigation & Recovery Strategy |
| :--- | :--- | :--- |
| **Port Collision** | Another application occupies port 3000. | Electron requests port `0` from the OS kernel, allowing the operating system to dynamically assign an unused ephemeral port. |
| **Duplicate App Launch** | User launches the application twice, causing SQLite write locks (`SQLITE_BUSY`). | Single-instance lock (`app.requestSingleInstanceLock`) focuses the existing window and immediately terminates the second process. |
| **Orphaned Background Server** | Electron process is killed abruptly (Task Manager / Force Quit), leaving the Node server hanging. | The child server monitors parent process heartbeat (IPC ping or standard input EOF); if parent terminates, the server self-exits immediately. |
| **System Sleep / Wake** | Laptop lid closes during deep research or long LLM streaming. | SSE client implements exponential backoff reconnection. Running tasks check database checkpoint status on resume. |
| **Offline Operation** | No internet connection available. | Local models (Ollama) and conversation search continue to function; network calls display clear offline diagnostic banners instead of infinite spinners. |
| **Abrupt Power Loss** | System shuts down mid-write to SQLite. | SQLite Write-Ahead Logging (`WAL`) ensures ACID transaction recovery upon next boot without table corruption. |
| **Corrupted Config File** | JSON or database schema corrupted. | Automatic schema migration with automatic `.bak` snapshot generation before applying structural changes. |

---

## 8. Step-by-Step Implementation Roadmap

```mermaid
flowchart TD
    Step1["Phase 1: Build Pipeline & Packaging Setup<br/>(Electron config, electron-builder, standalone build adapter)"] --> Step2["Phase 2: Supervisor & Process Lifecycle<br/>(main.js, port 0 allocator, ephemeral token generator)"]
    Step2 --> Step3["Phase 3: Native Bridge & Storage Adaptation<br/>(userData path resolution, safeStorage, preload IPC)"]
    Step3 --> Step4["Phase 4: Security Hardening & Protocol Defense<br/>(CORS middleware, navigation locks, shell.openExternal)"]
    Step4 --> Step5["Phase 5: Search & Scraping Fallback Integration<br/>(Desktop settings panel, external SearXNG health check)"]
    Step5 --> Step6["Phase 6: Multi-OS Packaging & CI/CD Release<br/>(macOS DMG / notarization, Windows NSIS / code signing)"]
```

### Phase 1: Standalone Build Pipeline Adaptation
1. Ensure `next.config.mjs` outputs `standalone`.
2. Configure build scripts to package standalone server artifacts, static bundles, and public directory assets into the application resources directory.
3. Add `electron` and `electron-builder` development dependencies.
4. Add rebuild scripts (`@electron/rebuild`) for native C++ addons (`better-sqlite3`).

### Phase 2: Electron Process Supervisor Implementation
1. Develop the main Electron entry script managing application lifecycle.
2. Implement child process launcher to boot `server.js` with dynamic environment variables (`PORT`, `DATA_DIR`, `API_KEY`).
3. Implement heartbeat monitoring between Electron supervisor and server process.

### Phase 3: Storage & Credential Bridge
1. Update database initialization logic to prioritize `DATA_DIR` pointing to the user application support directory.
2. Implement preload script exposing secure bridge methods (`getPlatform`, `getVersion`, `selectFile`, `encryptSecret`, `decryptSecret`).

### Phase 4: Security Middleware & Guards
1. Implement request authorization validation in Next.js middleware against the ephemeral startup secret.
2. Implement `setWindowOpenHandler` and `will-navigate` listeners to enforce external browser opening for external URLs.

### Phase 5: Search & Scraper UI Updates
1. Enhance the settings interface to provide direct input for external SearXNG instances with ping validation.
2. Add provider toggles for direct search engines (Tavily, Brave, Google).

### Phase 6: Multi-Architecture Packaging & CI/CD
1. Configure `electron-builder` configuration for target platforms:
   - **macOS**: DMG and ZIP packages for Apple Silicon (`arm64`) and Intel (`x64`), with entitlements for Hardened Runtime and Notarization.
   - **Windows**: NSIS installer (`.exe`) and portable executable for `x64`.
2. Create automated GitHub Actions release workflow building signed desktop binaries alongside Docker images.
