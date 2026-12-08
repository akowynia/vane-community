import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import {
  constantTimeCompare,
  getExpectedApiKey,
  getTrustedClientIp,
  isApiKeyAuthorized,
  isLoopbackIp,
} from './clientIp';

export const SETUP_TOKEN_COOKIE = 'vane_setup_token';

const PHASE_PRODUCTION_BUILD = 'phase-production-build';

const globalForSetup = globalThis as typeof globalThis & {
  __vaneSetupToken?: string;
  __vaneSetupTokenLogged?: boolean;
};

function getSetupTokenPath(): string {
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  return path.join(path.resolve(dataDir), 'setup.token');
}

function getConfigPath(): string {
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  return path.join(path.resolve(dataDir), 'config.json');
}

function isSetupAlreadyCompleteFromDisk(): boolean {
  try {
    const configPath = getConfigPath();
    if (!fs.existsSync(configPath)) return false;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return Boolean(parsed?.setupComplete);
  } catch {
    return false;
  }
}

/**
 * Get or lazily generate the one-time bootstrap setup token.
 * Returns null during Next.js build phase or if setup is already complete.
 */
export function getOrCreateSetupToken(): string | null {
  if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) {
    return null;
  }

  const envToken = process.env.SETUP_TOKEN?.trim();
  if (envToken) {
    return envToken;
  }

  if (isSetupAlreadyCompleteFromDisk()) {
    return null;
  }

  if (globalForSetup.__vaneSetupToken) {
    return globalForSetup.__vaneSetupToken;
  }

  const tokenPath = getSetupTokenPath();
  const dir = path.dirname(tokenPath);
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignore directory creation failure and fall back to memory
    }
  }

  if (fs.existsSync(tokenPath)) {
    try {
      const existing = fs.readFileSync(tokenPath, 'utf-8').trim();
      if (existing.length >= 16) {
        globalForSetup.__vaneSetupToken = existing;
        return existing;
      }
    } catch {
      // Regenerate if unreadable
    }
  }

  const generated = crypto.randomBytes(16).toString('hex');
  try {
    fs.writeFileSync(tokenPath, generated, { mode: 0o600 });
    try {
      fs.chmodSync(tokenPath, 0o600);
    } catch {
      // Ignore on platforms without POSIX chmod
    }
  } catch (err) {
    console.warn('[SECURITY] Failed to persist setup token file:', err);
  }

  globalForSetup.__vaneSetupToken = generated;
  return generated;
}

/**
 * Log the bootstrap setup token once on server startup when setup is incomplete
 * and no global API_KEY is configured.
 */
export function ensureSetupTokenLogged(): void {
  if (
    process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD ||
    globalForSetup.__vaneSetupTokenLogged ||
    isSetupAlreadyCompleteFromDisk()
  ) {
    return;
  }

  const token = getOrCreateSetupToken();
  if (token) {
    globalForSetup.__vaneSetupTokenLogged = true;
    console.log(
      `\n[SECURITY] First-run setup is incomplete. Non-loopback setup requires API_KEY or SETUP_TOKEN:\n[SECURITY] SETUP_TOKEN=${token}\n`,
    );
  }
}

/**
 * Verify a candidate token against the active setup token or global API key.
 */
export function verifySetupSecret(candidate: string): boolean {
  const trimmed = (candidate || '').trim();
  if (!trimmed) return false;

  const expectedApiKey = getExpectedApiKey();
  if (expectedApiKey && constantTimeCompare(trimmed, expectedApiKey)) {
    return true;
  }

  const setupToken = getOrCreateSetupToken();
  if (setupToken && constantTimeCompare(trimmed, setupToken)) {
    return true;
  }

  return false;
}

/**
 * Remove the persisted setup token file after setup completes.
 */
export function clearSetupToken(): void {
  globalForSetup.__vaneSetupToken = undefined;
  try {
    const tokenPath = getSetupTokenPath();
    if (fs.existsSync(tokenPath)) {
      fs.unlinkSync(tokenPath);
    }
  } catch {
    // Best-effort cleanup
  }
}

function isHeadersLike(obj: NextRequest | Request | Headers): obj is Headers {
  return (
    typeof (obj as any)?.get === 'function' &&
    typeof (obj as any)?.headers?.get !== 'function'
  );
}

function extractSetupCookie(
  req: NextRequest | Request | Headers,
): string | null {
  if (
    !isHeadersLike(req) &&
    'cookies' in req &&
    typeof (req as NextRequest).cookies?.get === 'function'
  ) {
    return (req as NextRequest).cookies.get(SETUP_TOKEN_COOKIE)?.value || null;
  }

  const cookieHeader = isHeadersLike(req)
    ? req.get('cookie') || ''
    : req.headers?.get('cookie') || '';

  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${SETUP_TOKEN_COOKIE}=([^;]+)`),
  );
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  return null;
}

function extractSetupHeaderToken(
  req: NextRequest | Request | Headers,
): string | null {
  const headers = isHeadersLike(req) ? req : req.headers;
  const setupHeader = headers.get('x-setup-token')?.trim();
  if (setupHeader) return setupHeader;

  const authHeader = headers.get('authorization')?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  return null;
}

/**
 * Check if an incoming request during first-run setup is authorized:
 * 1. Direct loopback socket connection (not forwarded via reverse proxy)
 * 2. Valid global API key
 * 3. Valid bootstrap SETUP_TOKEN (via header or HttpOnly setup cookie)
 */
export function isSetupRequestAuthorized(
  req: NextRequest | Request | Headers,
  trustedProxies: string[] = [],
): boolean {
  const clientInfo = getTrustedClientIp(req, trustedProxies);
  if (!clientInfo.isTrustedProxy && isLoopbackIp(clientInfo.ip)) {
    return true;
  }

  const expectedKey = getExpectedApiKey();
  if (expectedKey && isApiKeyAuthorized(req, expectedKey)) {
    return true;
  }

  const headerToken = extractSetupHeaderToken(req);
  if (headerToken && verifySetupSecret(headerToken)) {
    return true;
  }

  const cookieToken = extractSetupCookie(req);
  if (cookieToken && verifySetupSecret(cookieToken)) {
    return true;
  }

  return false;
}
