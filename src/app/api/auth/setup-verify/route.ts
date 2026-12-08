export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import configManager from '@/lib/config';
import { getTrustedClientIp } from '@/lib/security/clientIp';
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit,
} from '@/lib/security/rateLimiter';
import {
  SETUP_TOKEN_COOKIE,
  verifySetupSecret,
} from '@/lib/security/setupToken';
import { isSecureCookie } from '@/lib/security/token';

export const POST = async (req: NextRequest) => {
  if (configManager.isSetupComplete()) {
    return NextResponse.json(
      { message: 'Initial setup is already complete.' },
      { status: 403 },
    );
  }

  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'unknown';
  const rateLimit = checkLoginRateLimit(`setup:${clientIp}`);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        message: `Too many failed verification attempts. Try again in ${rateLimit.retryAfterSeconds} seconds.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.retryAfterSeconds || 60),
        },
      },
    );
  }

  if (rateLimit.delayMs && rateLimit.delayMs > 0) {
    await new Promise((res) => setTimeout(res, rateLimit.delayMs));
  }

  try {
    const body = await req.json().catch(() => ({}));
    const token = typeof body?.token === 'string' ? body.token.trim() : '';

    if (!token || !verifySetupSecret(token)) {
      recordLoginFailure(`setup:${clientIp}`);
      return NextResponse.json(
        { message: 'Invalid setup token or API key.' },
        { status: 401 },
      );
    }

    resetLoginRateLimit(`setup:${clientIp}`);

    const response = NextResponse.json(
      { success: true, message: 'Setup access verified.' },
      { status: 200 },
    );

    response.cookies.set(SETUP_TOKEN_COOKIE, token, {
      httpOnly: true,
      secure: isSecureCookie(req),
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60, // 1 hour window to finish initial setup
    });

    return response;
  } catch (err) {
    console.error('Error verifying setup token:', err);
    return NextResponse.json(
      { message: 'Failed to verify setup token.' },
      { status: 500 },
    );
  }
};
