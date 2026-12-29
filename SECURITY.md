# Security Policy

## Supported Versions

Security fixes are applied to the latest minor release line only.

| Version | Supported |
| ------- | --------- |
| 1.4.x   | Yes       |
| < 1.4.0 | No        |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Report vulnerabilities privately using GitHub Private Vulnerability Reporting:

- https://github.com/akowynia/vane-community/security/advisories/new

To help triage the report efficiently, please include:

- Vane-Community version or commit hash and deployment mode (Docker full/slim/MCP, Desktop App Beta, or source).
- Instance mode (`single` or `multi`) and whether network exposure or a global `API_KEY` is enabled.
- Minimal reproduction steps or proof-of-concept request.
- Expected impact (e.g., SSRF, privilege escalation, secret exposure, XSS).

You can expect an acknowledgment within **72 hours**. Once verified, we will coordinate a fix and disclosure timeline privately before publishing an advisory.

## Implemented Security Controls

The controls below reflect the security architecture currently implemented in this repository:

- **SSRF and DNS-Rebinding Defenses**: Outbound user- and agent-supplied URLs are validated against a strict `http:`/`https:` allowlist, reject embedded credentials, block private/loopback/reserved IPv4 and IPv6 ranges plus cloud metadata endpoints (AWS, GCP, Azure, and Alibaba IMDS), and resolve DNS before connecting. Playwright scraping re-validates redirects and sub-resource requests at interception time. Local LLM providers (Ollama, LM Studio, Lemonade), SearXNG, and SMTP relays permit loopback and LAN addresses while unconditionally blocking cloud metadata targets.
- **Authentication and Multi-User RBAC**: Supports Single-User and Multi-User modes with `admin`, `member`, and `guest` roles. Enabling Multi-User mode requires a custom admin username (rejecting default `admin`). Passwords are hashed with OWASP `scrypt`, API keys and secrets use constant-time comparison (`timingSafeEqual`), and browser sessions use `HttpOnly` HMAC-signed cookies. Login and password-reset endpoints enforce per-IP sliding-window rate limiting, and rolling token quotas apply across 5-hour, daily, weekly, and monthly windows.
- **Encrypted Credential Vault and Secret Masking**: Provider API keys, SMTP credentials, and search-engine API keys are encrypted at rest with AES-256-GCM (`enc:v1:...`). API responses mask sensitive fields and preserve existing secrets during partial updates.
- **API and Web Hardening**: State-mutating browser requests enforce CSRF `Origin`/`Referer` checks against `Host`. Configuration updates use a strict key allowlist blocking prototype-pollution keys (`__proto__`, `constructor`, `prototype`). Provider errors are sanitized to prevent HTML or internal service response leakage. Responses include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `X-XSS-Protection` headers. Document parsing runs in JavaScript without backend shell execution (`child_process` is not used in the server backend).

For detailed architectural notes, see the [Security Architecture](docs/architecture/SECURITY.md) and [Roles, Vault & Multi-User](docs/architecture/ROLES_VAULT_AND_MULTIUSER.md) documentation.
