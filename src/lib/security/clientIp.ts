import crypto from 'node:crypto';
import http from 'node:http';
import type { NextRequest } from 'next/server';

const SOCKET_IP_HEADER = 'x-vane-socket-ip';
const SOCKET_SIG_HEADER = 'x-vane-socket-sig';

const globalForSocketIp = globalThis as typeof globalThis & {
  __vaneSocketIpSecret?: string;
  __vaneSocketHookInstalled?: boolean;
};

function getInternalSocketSecret(): string {
  if (!globalForSocketIp.__vaneSocketIpSecret) {
    if (!process.env.__VANE_INTERNAL_SOCKET_SECRET) {
      process.env.__VANE_INTERNAL_SOCKET_SECRET = crypto
        .randomBytes(32)
        .toString('hex');
    }
    globalForSocketIp.__vaneSocketIpSecret =
      process.env.__VANE_INTERNAL_SOCKET_SECRET;
  }
  return globalForSocketIp.__vaneSocketIpSecret;
}

function signSocketIp(ip: string): string {
  return crypto
    .createHmac('sha256', getInternalSocketSecret())
    .update(ip)
    .digest('hex');
}

/**
 * Constant-time string comparison resistant to timing side-channels.
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolve globally configured API key from environment variables.
 */
export function getExpectedApiKey(): string | undefined {
  return (
    process.env.API_KEY ||
    process.env.AUTH_SECRET ||
    process.env.VANE_API_KEY ||
    undefined
  );
}

/**
 * Verify whether a request carries a valid global API key.
 */
export function isApiKeyAuthorized(
  request: NextRequest | Request | Headers,
  expectedKey: string,
): boolean {
  const headers = resolveHeaders(request);
  if (!headers) {
    return false;
  }

  const authHeader = headers.get('authorization');
  if (authHeader) {
    const parts = authHeader.trim().split(/\s+/);
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
      if (constantTimeCompare(parts[1], expectedKey)) return true;
    }
  }

  const customKeyHeader = headers.get('x-api-key');
  if (
    customKeyHeader &&
    constantTimeCompare(customKeyHeader.trim(), expectedKey)
  ) {
    return true;
  }

  if (
    request &&
    typeof request === 'object' &&
    !isHeadersLike(request) &&
    'cookies' in request &&
    typeof (request as NextRequest).cookies?.get === 'function'
  ) {
    const cookieKey = (request as NextRequest).cookies.get(
      'vane_api_key',
    )?.value;
    if (cookieKey && constantTimeCompare(cookieKey, expectedKey)) {
      return true;
    }
  } else {
    const cookieHeader = headers.get('cookie') || '';
    const match = cookieHeader.match(/(?:^|;\s*)vane_api_key=([^;]+)/);
    if (match) {
      try {
        const cookieVal = decodeURIComponent(match[1]);
        if (constantTimeCompare(cookieVal, expectedKey)) return true;
      } catch {
        // Ignore malformed URI component
      }
    }
  }

  return false;
}

/**
 * Hook Node.js http.Server request events once at startup to capture the true
 * TCP socket peer address before Next.js strips socket references from NextRequest.
 */
export function installSocketIpCapture(): void {
  if (globalForSocketIp.__vaneSocketHookInstalled) {
    return;
  }
  globalForSocketIp.__vaneSocketHookInstalled = true;

  // Ensure the secret is initialized once before handling any requests
  getInternalSocketSecret();

  const originalEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (
    this: http.Server,
    event: string | symbol,
    ...args: any[]
  ): boolean {
    if (event === 'request' && args[0] && args[0].headers) {
      const req = args[0] as http.IncomingMessage;
      // Strip any client-supplied internal socket headers unconditionally
      delete req.headers[SOCKET_IP_HEADER];
      delete req.headers[SOCKET_SIG_HEADER];

      const remoteIp = (req.socket?.remoteAddress || '').trim();
      if (remoteIp) {
        req.headers[SOCKET_IP_HEADER] = remoteIp;
        req.headers[SOCKET_SIG_HEADER] = signSocketIp(remoteIp);
      }
    }
    return originalEmit.apply(this, [event, ...args] as any);
  };
}

/**
 * Determine whether an object is a Headers-like map (including Next.js HeadersAdapter)
 * rather than a Request or NextRequest instance.
 */
export function isHeadersLike(
  obj: NextRequest | Request | Headers,
): obj is Headers {
  if (!obj || typeof obj !== 'object') {
    return false;
  }
  if (typeof Headers !== 'undefined' && obj instanceof Headers) {
    return true;
  }
  if (typeof (obj as any).get !== 'function') {
    return false;
  }
  // Next.js `headers()` returns a HeadersAdapter (extends Headers) which has an
  // internal plain-object `headers` property without a `get` method. Only treat
  // the value as a Request when its `headers` property is itself Headers-like.
  const nested = (obj as any).headers;
  return !(nested && typeof nested.get === 'function');
}

function resolveHeaders(
  reqOrHeaders: NextRequest | Request | Headers,
): Headers | null {
  if (!reqOrHeaders || typeof reqOrHeaders !== 'object') {
    return null;
  }
  if (isHeadersLike(reqOrHeaders)) {
    return reqOrHeaders;
  }
  const candidate = (reqOrHeaders as Request).headers;
  if (candidate && typeof candidate.get === 'function') {
    return candidate;
  }
  return null;
}

function getHeader(
  reqOrHeaders: NextRequest | Request | Headers,
  name: string,
): string | null {
  return resolveHeaders(reqOrHeaders)?.get(name) ?? null;
}

function extractVerifiedSocketIp(
  reqOrHeaders: NextRequest | Request | Headers,
): string {
  const claimedIp = getHeader(reqOrHeaders, SOCKET_IP_HEADER)?.trim() || '';
  const claimedSig = getHeader(reqOrHeaders, SOCKET_SIG_HEADER)?.trim() || '';
  if (claimedIp && claimedSig) {
    const expectedSig = signSocketIp(claimedIp);
    if (constantTimeCompare(claimedSig, expectedSig)) {
      return claimedIp;
    }
  }

  if (!isHeadersLike(reqOrHeaders)) {
    const direct =
      (reqOrHeaders as any).ip ||
      (reqOrHeaders as any).socket?.remoteAddress ||
      '';
    if (typeof direct === 'string' && direct.trim()) {
      return direct.trim();
    }
  }

  return '';
}

/**
 * Resolve trusted client IP from verified socket peer address, honoring
 * X-Forwarded-For / X-Real-IP only when the direct socket is a trusted proxy.
 */
export function getTrustedClientIp(
  reqOrHeaders: NextRequest | Request | Headers,
  trustedProxies: string[] = [],
): {
  ip: string;
  directSocketIp: string;
  isTrustedProxy: boolean;
} {
  const directSocketIp = extractVerifiedSocketIp(reqOrHeaders);

  const envTrusted = [
    ...(process.env.TRUSTED_PROXY_IPS || '').split(','),
    ...(process.env.TRUSTED_PROXIES || '').split(','),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const allTrustedProxies = new Set([...trustedProxies, ...envTrusted]);

  const isTrusted = Boolean(
    directSocketIp && allTrustedProxies.has(directSocketIp),
  );

  if (isTrusted) {
    const forwardedFor = getHeader(reqOrHeaders, 'x-forwarded-for');
    if (forwardedFor) {
      const clientIp = forwardedFor.split(',')[0].trim();
      if (clientIp) {
        return { ip: clientIp, directSocketIp, isTrustedProxy: true };
      }
    }
    const realIp = getHeader(reqOrHeaders, 'x-real-ip');
    if (realIp && realIp.trim()) {
      return { ip: realIp.trim(), directSocketIp, isTrustedProxy: true };
    }
  }

  return { ip: directSocketIp, directSocketIp, isTrustedProxy: false };
}

/**
 * Check whether an IP address is strictly a loopback interface address.
 * Never inspects the Host header or treats empty strings as local.
 */
export function isLoopbackIp(ip: string): boolean {
  const normalized = (ip || '').trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1'
  );
}

/**
 * Determine whether Single-User mode requires explicit authentication (API key or admin session).
 * - When a global API_KEY is configured, authentication is always required.
 * - When network exposure is enabled with an admin password, non-loopback requests require authentication.
 * - Otherwise (default local/Docker/LAN single-user setup without env API_KEY), access is open without lockouts.
 */
export function isSingleUserAuthRequired(params: {
  isLocal: boolean;
  exposeToNetwork: boolean;
  hasAdminPassword: boolean;
  hasEnvApiKey: boolean;
}): boolean {
  if (params.hasEnvApiKey) {
    return true;
  }
  if (params.exposeToNetwork && params.hasAdminPassword && !params.isLocal) {
    return true;
  }
  return false;
}
