export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit,
} from '@/lib/security/rateLimiter';
import { verifyPassword } from '@/lib/security/password';
import { createSessionToken, isSecureCookie } from '@/lib/security/token';
import {
  constantTimeCompare,
  getExpectedApiKey,
  getTrustedClientIp,
} from '@/lib/security/clientIp';
import configManager from '@/lib/config';
import db from '@/lib/db';
import { users } from '@/lib/db/schema';
import { and, eq } from 'drizzle-orm';

const LoginRequestSchema = z.object({
  username: z.string().optional(),
  password: z.string().optional(),
  apiKey: z.string().optional(),
});

export const POST = async (req: NextRequest) => {
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'unknown';
  const rateLimit = checkLoginRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        message: `Too many failed login attempts. Try again in ${rateLimit.retryAfterSeconds} seconds.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.retryAfterSeconds || 60),
        },
      },
    );
  }

  // Artificial anti-brute-force delay
  if (rateLimit.delayMs && rateLimit.delayMs > 0) {
    await new Promise((res) => setTimeout(res, rateLimit.delayMs));
  }

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = LoginRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      recordLoginFailure(clientIp);
      return NextResponse.json(
        { message: 'Invalid login payload.' },
        { status: 400 },
      );
    }

    const { username, password, apiKey } = parsed.data;
    const trimmedApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    const adminPasswordHash = configManager.getConfig(
      'auth.adminPasswordHash',
      null,
    );

    let authSuccess = false;
    let userId = 'admin';
    let trimmedUsername = 'admin';
    let role: 'admin' | 'member' | 'guest' = 'admin';
    let userDisplayName = 'Administrator';

    if (trimmedApiKey) {
      const expectedKey = getExpectedApiKey();
      if (!expectedKey || !constantTimeCompare(trimmedApiKey, expectedKey)) {
        recordLoginFailure(clientIp);
        return NextResponse.json(
          { message: 'Invalid API key.' },
          { status: 401 },
        );
      }

      authSuccess = true;
      if (instanceMode === 'multi') {
        const dbAdmin = await db.query.users.findFirst({
          where: and(eq(users.role, 'admin'), eq(users.status, 'active')),
        });
        if (dbAdmin) {
          userId = dbAdmin.id;
          trimmedUsername = dbAdmin.username;
          role = 'admin';
          userDisplayName = dbAdmin.displayName || dbAdmin.username;
        }
      }
    } else {
      if (!username || !password) {
        recordLoginFailure(clientIp);
        return NextResponse.json(
          { message: 'Username and password are required.' },
          { status: 400 },
        );
      }

      trimmedUsername = String(username).trim().toLowerCase();
      const trimmedPassword = String(password).trim();

      // Single-User admin login requires an explicit configured password hash and "admin" username
      if (instanceMode === 'single') {
        if (!adminPasswordHash) {
          recordLoginFailure(clientIp);
          return NextResponse.json(
            {
              message:
                'Administrator password is not configured. Configure an admin password or authenticate with API_KEY.',
            },
            { status: 403 },
          );
        }

        if (trimmedUsername === 'admin') {
          authSuccess = verifyPassword(trimmedPassword, adminPasswordHash);
        }
      }

      // Check Multi-User DB
      if (!authSuccess && instanceMode === 'multi') {
        const dbUser = await db.query.users.findFirst({
          where: eq(users.username, trimmedUsername),
        });

        if (dbUser && dbUser.status === 'active') {
          const passwordMatches = verifyPassword(
            trimmedPassword,
            dbUser.passwordHash,
          );
          if (passwordMatches) {
            authSuccess = true;
            userId = dbUser.id;
            role = dbUser.role as 'admin' | 'member' | 'guest';
            userDisplayName = dbUser.displayName || dbUser.username;
          }
        } else if (trimmedUsername === 'admin' && adminPasswordHash) {
          // Legacy fallback only when no DB admin account exists
          const dbAdmin = await db.query.users.findFirst({
            where: eq(users.role, 'admin'),
          });
          if (!dbAdmin) {
            authSuccess = verifyPassword(trimmedPassword, adminPasswordHash);
          }
        }
      }

      if (!authSuccess) {
        recordLoginFailure(clientIp);
        return NextResponse.json(
          { message: 'Invalid username or password.' },
          { status: 401 },
        );
      }
    }

    // Reset rate limiter on successful auth
    resetLoginRateLimit(clientIp);

    const token = await createSessionToken({
      userId,
      username: trimmedUsername,
      role,
    });

    const response = NextResponse.json(
      {
        message: 'Login successful.',
        user: {
          id: userId,
          username: trimmedUsername,
          displayName: userDisplayName,
          role,
        },
      },
      { status: 200 },
    );

    // Set secure HTTP-only cookie
    response.cookies.set('vane_session', token, {
      httpOnly: true,
      secure: isSecureCookie(req),
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return response;
  } catch (err: any) {
    console.error('Error during login:', err);
    return NextResponse.json(
      { message: 'An error occurred during login.' },
      { status: 500 },
    );
  }
};
