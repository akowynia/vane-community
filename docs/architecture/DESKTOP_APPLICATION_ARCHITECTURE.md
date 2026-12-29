# Desktop Application Architecture (macOS, Windows & Linux) — Beta

> **Release Status — Beta:** The standalone Desktop Application (`full` and `slim` editions for macOS, Windows, and Linux) is currently distributed as a **Beta** release. Core functionality is feature-complete, while OS packaging, code signing/notarization, and platform edge cases continue to be refined based on community feedback.

## 1. Executive Summary & Architectural Motivation

Vane-Community has historically operated as a containerized solution packaged via Docker. While Docker provides consistent runtime environments for multi-tier microservices (Next.js, Python SearXNG, Playwright, and local scraper containers), desktop end-users on macOS, Windows, and Linux face friction:

- Requirement to install and keep Docker Desktop running.
- High memory and CPU overhead caused by virtualized Linux kernels (especially on Windows WSL2 and macOS Hypervisor).
- Complex volume binding and host-gateway networking configurations.
- Absence of native OS features such as dock/taskbar badges, system tray controls, native notifications, and automatic background updates.

This architecture defines the blueprint for transforming Vane-Community into a first-class, standalone native desktop application for macOS, Windows, and Linux, while preserving the existing container distribution pipeline for server and self-hosted environments.

---

## 2. Technology Selection & Architectural Evaluation

Three primary desktop paradigms were evaluated for bundling Next.js and its server-side ecosystem:

| Criteria                                         | Approach A: Electron                                   | Approach B: Tauri (v2)                                  | Approach C: Native Webview / PWA Launcher           |
| :----------------------------------------------- | :----------------------------------------------------- | :------------------------------------------------------ | :-------------------------------------------------- |
| **Next.js Standalone Compatibility**             | **Native** (First-class Node.js runtime)               | Complex (Requires bundling Node.js as external sidecar) | Limited (Depends on host browser & separate server) |
| **Native C++ Addons (`better-sqlite3`, Canvas)** | **Full** (Prebuilds & ABI compilation supported)       | High complexity (Must bridge SQLite via Rust IPC)       | None (Requires user to install Node.js runtime)     |
| **Streaming & SSE Support**                      | **Zero-latency** local loopback streaming              | Complex serialization over Rust IPC boundary            | Native via browser network stack                    |
| **Operating System Integration**                 | **Comprehensive** (Tray, Dock, Menus, Keychain, DPAPI) | Comprehensive (Tray, Menus, OS storage)                 | Minimal / Browser-level only                        |
| **Distribution Footprint**                       | ~120-150 MB installer                                  | ~60-80 MB (with Node sidecar)                           | ~10-20 MB                                           |
| **Implementation Risk**                          | **Low** (Proven for Next.js fullstack apps)            | High (Cross-platform Node sidecar lifecycle)            | High (Poor UX, dependency on external runtime)      |

### Selected Framework: Electron with Next.js Standalone Engine

Electron is selected as the primary desktop framework because:

1. Vane-Community relies heavily on server-side Next.js route handlers, Server-Sent Events (SSE) streaming for real-time AI responses, and native C++ modules (`better-sqlite3`).
2. Electron natively embeds the Node.js runtime, allowing the Next.js standalone server to run inside a dedicated `utilityProcess` worker without requiring user-installed runtimes.
3. It provides OS-level security primitives, hardened sandboxing, and native integration for macOS, Windows, and Linux.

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
        NSS["Next.js Standalone Server<br/>(utilityProcess on Ephemeral Loopback)"]
        SQLite[("Local SQLite Database<br/>(WAL Mode in User Data)")]
        BundledSearch["Embedded SearXNG Engine (Full Edition)<br/>(Portable Python 3.12 + Waitress on Ephemeral Loopback)"]
    end

    subgraph "External Providers & Optional Engines"
        Ollama["Local Ollama Engine<br/>(Loopback Port 11434)"]
        CloudLLM["Cloud AI APIs<br/>(OpenAI, Anthropic, Gemini, Groq)"]
        ExtSearch["External / Docker SearXNG<br/>(Slim Edition or Custom Override)"]
    end

    EMP -->|"utilityProcess.fork & Lifecycle"| NSS
    EMP -->|"spawn, Health Check & Settings Watch (Full)"| BundledSearch
    EMP -->|"Splash, Error Recovery & Window"| Renderer
    Renderer -->|"Secure IPC (via contextBridge)"| Preload
    Preload -->|"Validated IPC Calls"| EMP
    Renderer -->|"Authenticated Loopback (VANE_DESKTOP_TOKEN)"| NSS
    NSS -->|"Direct Disk I/O"| SQLite
    NSS -->|"Inference Requests"| Ollama
    NSS -->|"HTTPS Streaming"| CloudLLM
    NSS -->|"Local Search (Full Default)"| BundledSearch
    NSS -->|"Search Override / Slim Mode"| ExtSearch
```

### 3.1. Electron Main Process

- **Process Supervisor**: Spawns the Next.js standalone server using Electron's `utilityProcess.fork`, avoiding duplicate macOS Dock icons and ensuring automatic cleanup when the parent exits.
- **Port Allocation**: Requests an ephemeral loopback port from the OS network stack, guaranteeing zero port collisions regardless of existing services.
- **Ephemeral Transport Secret**: Generates a cryptographically strong 256-bit random `VANE_DESKTOP_TOKEN` on every launch. This token is passed only to the local server environment and injected by the Electron session filter on loopback requests, ensuring external browser processes cannot access the local server while keeping user session secrets (`AUTH_SECRET`) independent.
- **Fast Health Readiness & Startup UX**: Immediately renders a built-in splash screen while polling the lightweight health endpoint (`200 OK` required, fail-fast on premature server exit). If startup or page loading fails, an interactive recovery screen displays sanitized diagnostic logs alongside "Retry" and "Open Logs Folder" actions.
- **Structured Diagnostic Logging**: Writes rotated diagnostic logs inside the OS user data logs folder while redacting ephemeral transport secrets.
- **Single Instance Guard**: Uses native single-instance locking to prevent duplicate instances from opening and locking the SQLite database.

### 3.2. Background Server Process

- Executes the compiled Next.js standalone entrypoint inside an isolated resource bundle.
- Reads dynamic runtime configuration (`PORT`, `DATA_DIR`, `UPLOADS_DIR`, `VANE_DESKTOP_TOKEN`) injected by the supervisor.
- Directs database, vault, uploads, and session secrets to the writable OS user application data directory instead of the read-only application bundle.

### 3.3. Electron Renderer Process

- Loads the local Next.js client URL over HTTP loopback once the health check passes.
- Operates with strict isolation: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, and `webSecurity: true`.
- Communicates with native OS features only through strongly-typed channels defined in the preload bridge.

---

### 3.4. Distribution Variants (`Full` vs `Slim`)

Mirroring the containerized distribution model, the desktop build pipeline produces two distinct installer variants:

- **Full Edition (Embedded SearXNG)**: Bundles a relocatable, architecture-matched Python 3.12 runtime, pinned SearXNG source, prebuilt wheels, and a multi-threaded Waitress WSGI server inside the application resources. On launch, the Electron supervisor allocates an ephemeral loopback port, provisions persistent SearXNG settings and a random secret inside the writable user data directory, spawns the local SearXNG process with `stdin` parent-death monitoring, and watches for search engine configuration updates to reload SearXNG automatically. Leaving the SearXNG URL blank in Settings uses the bundled instance automatically, while entering a custom URL overrides it.
- **Slim Edition (External SearXNG)**: Omits the embedded Python and SearXNG runtime to minimize installer footprint. Users connect to an external or containerized SearXNG instance configured in Search Settings.

---

## 4. Cross-Platform Data Storage & State Persistence

In the containerized setup, data resides in container volumes. On the desktop, files adhere to native operating system directory conventions resolved via Electron's `userData` path:

### 4.1. Directory Locations

- **macOS**: Standard Application Support directory resolved via native application path APIs.
- **Windows**: Standard Local AppData or Roaming AppData directory resolved via native application path APIs.
- **Linux**: Standard XDG configuration directory resolved via native application path APIs (`userData`).

### 4.2. Database & Assets Architecture

- **Database (`db.sqlite`)**: Stored within the designated user data directory resolved via `DATA_DIR`.
- **WAL Mode Activation**: The SQLite instance executes `journal_mode = WAL` and `synchronous = NORMAL` at runtime (skipped during production build analysis) to ensure durability and concurrent read/write performance.
- **Uploads & Temporary Storage**: Document uploads and extracted chunks resolve via `UPLOADS_DIR` (or `DATA_DIR`) in the writable user data folder, preventing permission conflicts inside read-only application bundles.

---

## 5. Clean Staging, Native Addons & Packaging Integrity

Packaging a Next.js standalone server inside Electron requires careful separation of build artifacts and native binaries:

1. **Clean Staging**: A dedicated staging script copies the compiled standalone output with symlink dereferencing, static client assets, public assets, and database migrations while stripping any local development database, configuration, key, or environment files.
2. **Native Canvas Binding Staging**: The Next.js file tracer only copies `@napi-rs/canvas` platform binaries that exist on the build host, so cross-target builds (e.g. Windows or Linux packages assembled on a macOS host) would ship without the required binding. Because `pdf-parse` loads `@napi-rs/canvas` eagerly, a missing platform binding crashes every search route at require time (HTTP 500). The staging script therefore fetches missing per-target bindings (`canvas-darwin-arm64`, `canvas-darwin-x64`, `canvas-win32-x64-msvc`, `canvas-linux-x64-gnu`, `canvas-linux-arm64-gnu`) from the npm registry into a local cache and stages them next to the canvas JS package in both the top-level and nested `pdf-parse` dependency scopes. The same mechanism stages `onnxruntime-node` per-target shared libraries (`onnxruntime.dll`, `DirectML.dll`, and versioned `libonnxruntime.so.*` libraries on Linux), preventing runtime initialization failures.
3. **Embedded SearXNG Compatibility Patches & Linux Wheels**: The staging script patches the pinned SearXNG source at build time: the Unix-only `pwd` import in the Valkey module is guarded (Windows lacks the module, which killed the embedded server at startup), and the network client honors the `VANE_SEARXNG_DNS_SERVERS` environment variable. The desktop runner probes c-ares DNS resolution (curl_cffi bypasses the OS resolver) and exports fallback public resolvers when auto-discovery fails — for example on Windows VMs with NAT DNS, where every search engine would otherwise fail with `DNSError` and return zero results. Both patches assert the expected upstream layout and fail the build loudly if the pinned SearXNG commit changes. For Linux (`x64` and `arm64`), the `full` variant bundles portable Python 3.12 runtimes with binary wheels targeting `manylinux_2_28` for broad glibc compatibility across major distributions.
4. **Slim Application Archive**: The Electron ASAR archive excludes root workspace `node_modules` and build helper scripts, keeping the main archive minimal while isolating server runtime dependencies inside standalone resources.
5. **After-Pack Native Sync & Verification**: An `afterPack` packaging hook copies the staged standalone dependencies into the packaged resources directory (overcoming `electron-builder` filtering behavior), prunes foreign-platform native prebuilds (`better-sqlite3`, `onnxruntime-node`, and `@napi-rs/canvas` bindings) to match the target OS and CPU architecture, enforces executable permissions on the bundled non-Windows Python binary, and runs fail-fast assertions verifying server entrypoint, static assets, migrations, native `.node` prebuilds (including the target `@napi-rs/canvas` binding and versioned `onnxruntime` shared library matching `.dll`, `.dylib`, `.so`, or `.so.<ver>`), and absence of sensitive runtime files.
6. **macOS Hardened Runtime Entitlements**: Entitlements grant JIT, unsigned executable memory, library validation relaxation (required for loading bundled native `.node` addons under Hardened Runtime), and local network client/server access while omitting unnecessary debugger entitlements.
7. **Linux Distribution Targets**: The Linux packager emits `AppImage`, `deb`, and `tar.gz` artifacts for both `x64` and `arm64` architectures across both `full` and `slim` variants, with a standardized desktop entry (`StartupWMClass`) and executable name (`vane-community`).

---

## 6. Cybersecurity & Threat Modeling (Security Specialist Analysis)

A local web server embedded inside a desktop application introduces specific attack vectors. The following security controls are implemented:

```mermaid
graph LR
    Attacker["Malicious Website<br/>(In User Browser)"] -.->|"Drive-By CSRF / DNS Rebinding"| Blocked["Security Perimeter<br/>(Host Check + VANE_DESKTOP_TOKEN + No CORS *)"]
    Blocked -->|"403 Forbidden"| Drop["Dropped"]
    Renderer["Vane Desktop Renderer"] -->|"Valid Token + Loopback Host"| Backend["Next.js Server Proxy"]
```

### 6.1. Protection Against Drive-By Web Attacks (CWE-346, CWE-1385)

- **Risk**: Any website visited in the user's standard web browser could attempt cross-origin or DNS-rebinding requests against the local server to exfiltrate chat history or configuration.
- **Mitigation**:
  1. **Host Header Enforcement**: The server proxy rejects any request whose `Host` header does not strictly match the bound loopback host and ephemeral port (`403 Forbidden`).
  2. **Constant-Time Transport Token Verification**: Every incoming request in desktop mode requires a valid `x-vane-desktop-token` header matching `VANE_DESKTOP_TOKEN` via constant-time comparison; unauthorized requests are rejected with `403 Forbidden`.
  3. **Untrusted Header Stripping**: Electron's `onBeforeSendHeaders` hook strips any caller-supplied desktop token on all requests and attaches the real token exclusively for exact loopback host and port matches.
  4. **Wildcard CORS Disabled**: Wildcard cross-origin response headers are suppressed in desktop mode.

### 6.2. Electron Renderer & IPC Hardening

- `contextIsolation = true`, `sandbox = true`, `nodeIntegration = false`, `webSecurity = true`.
- **Linux Sandbox Preservation**: The application never hardcodes `--no-sandbox`. Debian (`.deb`) packages include `electron-builder`'s AppArmor user-namespace profile so the Chromium sandbox operates cleanly on Ubuntu 24.04+ and other restricted distributions.
- **Navigation Guarding**: External `http` and `https` links are intercepted via window open and navigation handlers and opened in the user's default OS browser via `shell.openExternal` (which delegates to `xdg-open` on Linux).
- **Filesystem Path Confinement**: IPC requests to reveal items in the OS file manager validate that resolved target paths reside strictly inside the application user data or downloads directories (resolving the XDG downloads directory inside a defensive `try/catch` guard on minimal Linux environments).

---

## 7. Edge Cases & Tester Mindset Analysis

| Edge Case                             | Failure Mode                                                                                | Mitigation & Recovery Strategy                                                                                                                                    |
| :------------------------------------ | :------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **App Moved to Read-Only Directory**  | Server crashes if dependencies or uploads attempt to read/write relative to the app bundle. | Standalone dependencies are explicitly verified inside packaged resources; `DATA_DIR` and `UPLOADS_DIR` always resolve to writable user data directories.         |
| **Port Collision**                    | Another application occupies port 3000.                                                     | Electron requests port `0` from the OS kernel, dynamically assigning an unused ephemeral loopback port.                                                           |
| **Duplicate App Launch**              | Second launch causes SQLite write contention.                                               | Single-instance lock restores and focuses the existing window and exits the duplicate process immediately.                                                        |
| **Premature Server Crash**            | UI hangs on a blank or black window.                                                        | Splash screen renders immediately; health check aborts as soon as the server exits and renders a recovery view with sanitized logs and retry controls.            |
| **Dock Re-activation While Starting** | Clicking the macOS Dock icon before startup finishes loads an invalid port.                 | Window creation inspects `serverState` and loads the splash, ready URL, or error view accordingly.                                                                |
| **Orphaned Background Server**        | App terminates abruptly, leaving a dangling Node server.                                    | Running inside Electron's `utilityProcess` ensures OS-managed teardown alongside explicit quit cleanup.                                                           |
| **Linux AppImage Read-Only Mount**    | AppImage mounts resources as read-only SquashFS, breaking writes relative to the bundle.    | All mutable state (SQLite, uploads, logs, SearXNG settings and secret) lives under XDG `userData`; bytecode generation is disabled (`PYTHONDONTWRITEBYTECODE=1`). |
| **Ubuntu 24.04+ AppArmor & FUSE**     | Unprivileged user namespaces or missing `libfuse2` prevent sandboxed AppImage startup.      | Recommend `.deb` installation on Ubuntu/Debian (bundles the AppArmor profile); AppImage users without FUSE can pass `--appimage-extract-and-run`.                 |
| **Minimal Linux Without XDG Dirs**    | Missing XDG downloads configuration throws inside Electron path lookup.                     | Downloads root resolution is wrapped in a defensive `try/catch`, keeping `userData` confinement active without crashing IPC handlers.                             |
| **X11 / Wayland Window Icon & PATH**  | Desktop entry launchers start with a stripped `PATH` or omit taskbar icons.                 | Main window explicitly supplies the bundled PNG icon on Linux, and the supervisor appends standard local binary directories to `PATH` (for Ollama, etc.).         |
