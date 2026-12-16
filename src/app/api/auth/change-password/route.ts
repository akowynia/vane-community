export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { users } from '@/lib/db/schema';
import { hashPassword, verifyPassword } from '@/lib/security/password';
import { resolveRequestUser } from '@/lib/security/rbac';
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit,
} from '@/lib/security/rateLimiter';
import { getTrustedClientIp } from '@/lib/security/clientIp';
import configManager from '@/lib/config';

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

/**
 * Self-service password change for the authenticated user.
 * Requires the current password; guards against brute force via the login rate limiter.
 */
export const POST = async (req: NextRequest) => {
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'unknown';
  const rateLimit = checkLoginRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        message: `Too many failed attempts. Try again in ${rateLimit.retryAfterSeconds} seconds.`,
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
    const user = await resolveRequestUser(req);

    if (!user) {
      return NextResponse.json(
        { message: 'Authentication is required to change a password.' },
        { status: 401 },
      );
    }

    if (user.role === 'guest' || user.id === 'guest') {
      return NextResponse.json(
        { message: 'Guest accounts do not have a password.' },
        { status: 403 },
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = ChangePasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          message:
            'The current password and a new password of at least 8 characters are required.',
        },
        { status: 400 },
      );
    }

    const { currentPassword, newPassword } = parsed.data;

    // Config-backed administrator (Single-User mode or Multi-User without a DB admin account)
    if (user.id === 'admin') {
      const adminPasswordHash = configManager.getConfig(
        'auth.adminPasswordHash',
        null,
      );

      if (!adminPasswordHash) {
        return NextResponse.json(
          {
            message:
              'No administrator password is configured. Set one in Access Control first.',
          },
          { status: 400 },
        );
      }

      if (!verifyPassword(currentPassword, adminPasswordHash)) {
        recordLoginFailure(clientIp);
        return NextResponse.json(
          { message: 'The current password is incorrect.' },
          { status: 401 },
        );
      }

      configManager.setAdminPassword(newPassword);
      resetLoginRateLimit(clientIp);
      return NextResponse.json(
        { message: 'Password changed successfully.' },
        { status: 200 },
      );
    }

    const dbUser = await db.query.users.findFirst({
      where: eq(users.id, user.id),
    });

    if (!dbUser) {
      return NextResponse.json(
        { message: 'User account not found.' },
        { status: 404 },
      );
    }

    if (!verifyPassword(currentPassword, dbUser.passwordHash)) {
      recordLoginFailure(clientIp);
      return NextResponse.json(
        { message: 'The current password is incorrect.' },
        { status: 401 },
      );
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, user.id));

    resetLoginRateLimit(clientIp);
    return NextResponse.json(
      { message: 'Password changed successfully.' },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error changing password:', err);
    return NextResponse.json(
      { message: 'An error occurred while changing the password.' },
      { status: 500 },
    );
  }
};
