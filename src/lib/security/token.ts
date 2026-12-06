import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Session Token implementation using Web Crypto API (crypto.subtle)
 * with a non-predictable secret loaded from env or persisted in DATA_DIR.
 */

export interface SessionPayload {
  userId: string;
  username: string;
  role: 'admin' | 'member' | 'guest';
  exp: number; // UNIX timestamp (seconds)
  iat: number; // UNIX timestamp (seconds)
}

const DEFAULT_SESSION_DURATION_SECONDS = 7 * 24 * 60 * 60; // 7 days
const PHASE_PRODUCTION_BUILD = 'phase-production-build';

const globalForSession = globalThis as typeof globalThis & {
  __vaneSessionSecret?: string;
};

function getSecretKey(): string | null {
  const envSecret =
    process.env.AUTH_SECRET ||
    process.env.API_KEY ||
    process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length > 0) {
    return envSecret.trim();
  }

  if (globalForSession.__vaneSessionSecret) {
    return globalForSession.__vaneSessionSecret;
  }

  // Never touch disk or generate secrets during Next.js production build analysis
  if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) {
    return null;
  }

  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  const secretPath = path.join(path.resolve(dataDir), 'session.secret');
  const dir = path.dirname(secretPath);

  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignore directory creation failure and fall back to ephemeral secret
    }
  }

  if (fs.existsSync(secretPath)) {
    try {
      const existing = fs.readFileSync(secretPath, 'utf-8').trim();
      if (existing.length >= 32) {
        globalForSession.__vaneSessionSecret = existing;
        return existing;
      }
    } catch {
      // Regenerate if unreadable
    }
  }

  const generated = randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    try {
      fs.chmodSync(secretPath, 0o600);
    } catch {
      // Ignore on platforms where chmod fails
    }
  } catch (err) {
    console.warn('[SECURITY] Failed to persist session.secret file:', err);
  }

  globalForSession.__vaneSessionSecret = generated;
  return generated;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str, 'utf-8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf-8');
}

async function getCryptoKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * Create a cryptographically signed HMAC-SHA256 session token
 */
export async function createSessionToken(
  payload: Omit<SessionPayload, 'exp' | 'iat'> & { exp?: number },
): Promise<string> {
  const secret = getSecretKey();
  if (!secret) {
    throw new Error('Session secret is unavailable.');
  }

  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: payload.exp || now + DEFAULT_SESSION_DURATION_SECONDS,
  };

  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const key = await getCryptoKey(secret);
  const enc = new TextEncoder();
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    enc.encode(dataToSign),
  );

  const encodedSignature = Buffer.from(signature)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${dataToSign}.${encodedSignature}`;
}

/**
 * Verify and decode an HMAC-SHA256 session token
 */
export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;

  const secret = getSecretKey();
  if (!secret) return null;

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const dataToVerify = `${encodedHeader}.${encodedPayload}`;

    const key = await getCryptoKey(secret);
    const enc = new TextEncoder();

    // Convert signature from base64url back to Buffer
    let sigBase64 = encodedSignature.replace(/-/g, '+').replace(/_/g, '/');
    while (sigBase64.length % 4 !== 0) {
      sigBase64 += '=';
    }
    const signatureBytes = Buffer.from(sigBase64, 'base64');

    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes as unknown as BufferSource,
      enc.encode(dataToVerify),
    );

    if (!isValid) return null;

    const payload: SessionPayload = JSON.parse(base64UrlDecode(encodedPayload));

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      return null; // Expired
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Determine whether a cookie should have the Secure flag.
 * Over plain HTTP (common in local docker / self-hosted environments without SSL),
 * Secure must be false; otherwise browsers reject and discard the cookie per RFC 6265bis.
 */
export function isSecureCookie(req?: Request | any | null): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (!req) return false;

  const forwardedProto =
    typeof req.headers?.get === 'function'
      ? req.headers.get('x-forwarded-proto')
      : null;

  if (forwardedProto) {
    return forwardedProto.toLowerCase().trim() === 'https';
  }

  const urlProto =
    req.nextUrl?.protocol ||
    (req.url ? new URL(req.url, 'http://localhost').protocol : '');
  return urlProto.replace(':', '').toLowerCase() === 'https';
}
