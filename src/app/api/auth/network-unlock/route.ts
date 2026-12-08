export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import configManager from '@/lib/config';
import { getExpectedApiKey, getTrustedClientIp } from '@/lib/security/clientIp';
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit,
} from '@/lib/security/rateLimiter';
import {
  clearNetworkUnlockToken,
  verifyNetworkUnlockSecret,
} from '@/lib/security/networkUnlockToken';
import { createSessionToken, isSecureCookie } from '@/lib/security/token';

const NetworkUnlockSchema = z.object({
  token: z.string().trim().min(1, 'Unlock token or API key is required.'),
  adminPassword: z.string().optional(),
});

export const POST = async (req: NextRequest) => {
  if (!configManager.isSetupComplete()) {
    return NextResponse.json(
      { message: 'Initial setup is not complete.' },
      { status: 400 },
    );
  }

  const instanceMode = configManager.getConfig('instanceMode', 'single');
  if (instanceMode !== 'single') {
    return NextResponse.json(
      { message: 'Network unlock applies only to Single-User mode.' },
      { status: 400 },
    );
  }

  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'unknown';
  const rateLimitKey = `network-unlock:${clientIp}`;
  const rateLimit = checkLoginRateLimit(rateLimitKey);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        message: `Too many failed unlock attempts. Try again in ${rateLimit.retryAfterSeconds} seconds.`,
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
    const rawBody = await req.json().catch(() => ({}));
    const parsed = NetworkUnlockSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          message:
            parsed.error.issues[0]?.message ||
            'Invalid unlock request payload.',
        },
        { status: 400 },
      );
    }

    const { token, adminPassword } = parsed.data;
    if (!verifyNetworkUnlockSecret(token)) {
      recordLoginFailure(rateLimitKey);
      return NextResponse.json(
        { message: 'Invalid network unlock token or API key.' },
        { status: 401 },
      );
    }

    const hasEnvApiKey = Boolean(getExpectedApiKey());
    const hasAdminPassword = Boolean(
      configManager.getConfig('auth.adminPasswordHash'),
    );
    const trimmedPassword =
      typeof adminPassword === 'string' ? adminPassword.trim() : '';

    if (!hasEnvApiKey && !hasAdminPassword && !trimmedPassword) {
      return NextResponse.json(
        {
          message:
            'Enabling network exposure requires setting an administrator password (min. 8 characters) or an API_KEY.',
        },
        { status: 400 },
      );
    }

    if (trimmedPassword && trimmedPassword.length < 8) {
      return NextResponse.json(
        {
          message: 'Administrator password must contain at least 8 characters.',
        },
        { status: 400 },
      );
    }

    resetLoginRateLimit(rateLimitKey);

    await configManager.setNetworkExposure(
      true,
      trimmedPassword ? { adminPassword: trimmedPassword } : undefined,
    );
    clearNetworkUnlockToken();

    const sessionToken = await createSessionToken({
      userId: 'admin',
      username: 'admin',
      role: 'admin',
    });

    const response = NextResponse.json(
      {
        success: true,
        message: 'Network exposure enabled and administrator session started.',
        exposeToNetwork: true,
      },
      { status: 200 },
    );

    response.cookies.set('vane_session', sessionToken, {
      httpOnly: true,
      secure: isSecureCookie(req),
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (err: any) {
    console.error('Error in /api/auth/network-unlock:', err);
    return NextResponse.json(
      { message: err?.message || 'Failed to unlock network access.' },
      { status: 400 },
    );
  }
};
