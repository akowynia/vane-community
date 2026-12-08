import { NextResponse, type NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { verifySessionToken } from './lib/security/token';
import {
  constantTimeCompare,
  getExpectedApiKey,
  getTrustedClientIp,
  isApiKeyAuthorized,
  isLoopbackIp,
} from './lib/security/clientIp';
import { isSetupRequestAuthorized } from './lib/security/setupToken';
import { lookupApiKeyMetadata } from './lib/security/apiKeys';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-XSS-Protection': 'mode=block',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, x-api-key, x-setup-token',
  'Access-Control-Max-Age': '86400',
};

function getRuntimeConfig(): {
  setupComplete: boolean;
  instanceMode: 'single' | 'multi';
  exposeToNetwork: boolean;
  allowGuestAccess: boolean;
  trustedProxies: string[];
} {
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
    const configPath = path.join(path.resolve(dataDir), 'config.json');
    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(content);
      return {
        setupComplete: Boolean(parsed.setupComplete),
        instanceMode: parsed.instanceMode || 'single',
        exposeToNetwork: Boolean(parsed.network?.exposeToNetwork),
        allowGuestAccess: Boolean(parsed.guestSettings?.allowGuestAccess),
        trustedProxies: Array.isArray(parsed.network?.trustedProxies)
          ? parsed.network.trustedProxies
          : [],
      };
    }
  } catch {
    // Return safe default if reading fails
  }
  return {
    setupComplete: false,
    instanceMode: 'single',
    exposeToNetwork: false,
    allowGuestAccess: false,
    trustedProxies: [],
  };
}

function withSecurityHeaders(
  response: NextResponse,
  isApiRoute: boolean,
  isDesktopMode = false,
): NextResponse {
  for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(header, value);
  }
  if (isApiRoute && !isDesktopMode) {
    for (const [header, value] of Object.entries(CORS_HEADERS)) {
      response.headers.set(header, value);
    }
  }
  return response;
}

function getApiResponseHeaders(
  isDesktopMode: boolean,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    ...SECURITY_HEADERS,
    ...(isDesktopMode ? {} : CORS_HEADERS),
    ...extra,
  };
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith('/api/');
  const desktopToken = process.env.VANE_DESKTOP_TOKEN?.trim();
  const isDesktopMode = Boolean(desktopToken);

  // Enforce strict loopback Host and ephemeral transport token in desktop mode
  if (desktopToken) {
    const hostHeader = (request.headers.get('host') || '').trim().toLowerCase();
    const expectedPort = (process.env.PORT || '3000').trim();
    const allowedHosts = new Set([
      `127.0.0.1:${expectedPort}`,
      `localhost:${expectedPort}`,
    ]);

    const providedDesktopToken = (
      request.headers.get('x-vane-desktop-token') || ''
    ).trim();

    if (
      !allowedHosts.has(hostHeader) ||
      !providedDesktopToken ||
      !constantTimeCompare(providedDesktopToken, desktopToken)
    ) {
      if (isApiRoute) {
        return NextResponse.json(
          {
            error: 'Forbidden',
            message: 'Desktop session authentication required.',
          },
          {
            status: 403,
            headers: SECURITY_HEADERS,
          },
        );
      }

      return new NextResponse('Forbidden', {
        status: 403,
        headers: SECURITY_HEADERS,
      });
    }
  }

  // Handle CORS preflight for API routes
  if (isApiRoute && request.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: getApiResponseHeaders(isDesktopMode),
    });
  }

  const runtimeConfig = getRuntimeConfig();
  const expectedKey = getExpectedApiKey();
  const clientInfo = getTrustedClientIp(request, runtimeConfig.trustedProxies);
  const isLocal = !clientInfo.isTrustedProxy && isLoopbackIp(clientInfo.ip);

  // 1. FRESH START / SETUP WIZARD:
  // Protect initial setup from remote takeover by unauthenticated callers.
  if (!runtimeConfig.setupComplete) {
    const isSetupAuthorized = isSetupRequestAuthorized(
      request,
      runtimeConfig.trustedProxies,
    );

    if (isApiRoute) {
      // Allow the setup verification endpoint itself without prior setup cookie
      if (pathname !== '/api/auth/setup-verify' && !isSetupAuthorized) {
        return NextResponse.json(
          {
            error: 'Unauthorized',
            message:
              'Initial setup verification required. Provide SETUP_TOKEN or API_KEY.',
          },
          {
            status: 401,
            headers: getApiResponseHeaders(isDesktopMode, {
              'WWW-Authenticate': 'Bearer',
            }),
          },
        );
      }
      return withSecurityHeaders(NextResponse.next(), true, isDesktopMode);
    }

    // For page requests during setup, allow "/" so SetupWizard can show the unlock prompt
    if (!isSetupAuthorized && pathname !== '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return withSecurityHeaders(
        NextResponse.redirect(url),
        false,
        isDesktopMode,
      );
    }

    return withSecurityHeaders(NextResponse.next(), false, isDesktopMode);
  }

  // 2. Resolve session token or API key if present
  let sessionUserRole: string | null = null;
  const sessionCookie = request.cookies.get('vane_session')?.value;
  let authBearerToken: string | null = null;
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    authBearerToken = authHeader.slice(7).trim();
  }

  const tokenToVerify = sessionCookie || authBearerToken;
  if (tokenToVerify) {
    const payload = await verifySessionToken(tokenToVerify);
    if (payload) {
      sessionUserRole = payload.role;
    }
  }

  // Check whether request has valid global API key or valid per-user DB API key
  const hasValidGlobalApiKey = expectedKey
    ? isApiKeyAuthorized(request, expectedKey)
    : false;
  const hasExplicitKeyOrBearer = Boolean(
    request.headers.get('x-api-key') || authBearerToken,
  );
  const apiKeyMeta =
    hasExplicitKeyOrBearer && !hasValidGlobalApiKey
      ? await lookupApiKeyMetadata(request)
      : { present: false, valid: false };

  const hasValidApiKey = hasValidGlobalApiKey || apiKeyMeta.valid;

  // 3. SINGLE-USER MODE: Network Exposure Enforcement (verified socket IP only)
  if (runtimeConfig.instanceMode === 'single') {
    if (!isLocal) {
      // Remote request in single-user mode
      if (!runtimeConfig.exposeToNetwork) {
        return NextResponse.json(
          {
            error: 'Network Access Disabled',
            message:
              'Access from external network devices is disabled. Enable "Expose instance to network" in settings to allow connections.',
          },
          {
            status: 403,
            headers: getApiResponseHeaders(isDesktopMode),
          },
        );
      }

      // If exposed to network, remote requests require valid authentication (API Key or Admin session)
      const isAuthenticated =
        hasValidGlobalApiKey ||
        (apiKeyMeta.valid && apiKeyMeta.role === 'admin') ||
        sessionUserRole === 'admin';
      if (!isAuthenticated && isApiRoute) {
        // Allow login/logout/me so remote administrators can authenticate with a configured password
        if (!pathname.startsWith('/api/auth/')) {
          return NextResponse.json(
            {
              error: 'Unauthorized',
              message:
                'Network access requires authorization. Provide an API key or log in as an administrator.',
            },
            {
              status: 401,
              headers: getApiResponseHeaders(isDesktopMode, {
                'WWW-Authenticate': 'Bearer',
              }),
            },
          );
        }
      }
    }
  }

  // 4. MULTI-USER MODE: Administrative Route Guards & Unauthenticated Lockdown
  if (runtimeConfig.instanceMode === 'multi') {
    const effectiveRole = hasValidGlobalApiKey
      ? 'admin'
      : sessionUserRole ||
        (apiKeyMeta.valid ? apiKeyMeta.role || 'member' : null);

    // Reject requests that explicitly present invalid Bearer / x-api-key credentials
    if (
      isApiRoute &&
      !pathname.startsWith('/api/auth/') &&
      hasExplicitKeyOrBearer &&
      !hasValidApiKey &&
      !sessionUserRole
    ) {
      return NextResponse.json(
        {
          error: 'Unauthorized',
          message: 'Invalid or expired credentials.',
        },
        {
          status: 401,
          headers: getApiResponseHeaders(isDesktopMode, {
            'WWW-Authenticate': 'Bearer',
          }),
        },
      );
    }

    if (!runtimeConfig.allowGuestAccess && !effectiveRole) {
      if (isApiRoute) {
        if (!pathname.startsWith('/api/auth/')) {
          return NextResponse.json(
            {
              error: 'Unauthorized',
              message: 'Authentication required.',
            },
            {
              status: 401,
              headers: getApiResponseHeaders(isDesktopMode, {
                'WWW-Authenticate': 'Bearer',
              }),
            },
          );
        }
      } else if (pathname !== '/') {
        const url = request.nextUrl.clone();
        url.pathname = '/';
        url.search = '';
        return withSecurityHeaders(
          NextResponse.redirect(url),
          false,
          isDesktopMode,
        );
      }
    }

    // Redirect non-admins trying to access /statistics page
    if (pathname === '/statistics') {
      const isAdmin = effectiveRole === 'admin';
      if (!isAdmin) {
        const url = request.nextUrl.clone();
        url.pathname = '/';
        return withSecurityHeaders(
          NextResponse.redirect(url),
          false,
          isDesktopMode,
        );
      }
    }

    const isSensitiveAdminRoute =
      pathname.startsWith('/api/config') ||
      pathname.startsWith('/api/users') ||
      pathname.startsWith('/api/statistics') ||
      pathname.startsWith('/api/diagnostics') ||
      (pathname.startsWith('/api/providers') &&
        (pathname.includes('/refresh') ||
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)));

    if (isSensitiveAdminRoute) {
      const isAdmin = effectiveRole === 'admin';
      if (!isAdmin) {
        return NextResponse.json(
          {
            error: 'Forbidden',
            message:
              'Access to this resource requires administrator privileges.',
          },
          {
            status: 403,
            headers: getApiResponseHeaders(isDesktopMode),
          },
        );
      }
    }
  }

  // 5. Explicit API Key enforcement if configured globally in environment
  if (expectedKey && isApiRoute && !hasValidApiKey && !sessionUserRole) {
    if (!pathname.startsWith('/api/auth/')) {
      return NextResponse.json(
        {
          message: 'Unauthorized. A valid API key or Bearer token is required.',
        },
        {
          status: 401,
          headers: getApiResponseHeaders(isDesktopMode, {
            'WWW-Authenticate': 'Bearer',
          }),
        },
      );
    }
  }

  return withSecurityHeaders(NextResponse.next(), isApiRoute, isDesktopMode);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
