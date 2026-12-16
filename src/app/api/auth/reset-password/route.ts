export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import db from '@/lib/db';
import { users, passwordResetTokens, userSessions } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { hashPassword } from '@/lib/security/password';
import {
  checkPasswordResetRateLimit,
  recordPasswordResetRequest,
} from '@/lib/security/rateLimiter';
import { getTrustedClientIp } from '@/lib/security/clientIp';

const ResetPasswordSchema = z.object({
  token: z.string().min(20).max(512),
  newPassword: z.string().min(8).max(128),
});

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const POST = async (req: NextRequest) => {
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'unknown';

  const rateLimit = checkPasswordResetRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { message: 'Too many requests. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.retryAfterSeconds || 60) },
      },
    );
  }

  recordPasswordResetRequest(clientIp);

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = ResetPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          message:
            'The current password and a new password of at least 8 characters are required.',
        },
        { status: 400 },
      );
    }

    const { token, newPassword } = parsed.data;
    const tokenHash = hashResetToken(token);
    const now = new Date();

    const tokenRow = await db.query.passwordResetTokens.findFirst({
      where: and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
      ),
    });

    if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < now.getTime()) {
      return NextResponse.json(
        { message: 'This reset link is invalid or has expired.' },
        { status: 400 },
      );
    }

    const dbUser = await db.query.users.findFirst({
      where: eq(users.id, tokenRow.userId),
    });

    if (!dbUser || dbUser.status !== 'active') {
      return NextResponse.json(
        { message: 'This reset link is invalid or has expired.' },
        { status: 400 },
      );
    }

    const nowIso = now.toISOString();

    // Mark the token as used and drop any other tokens for this account
    await db
      .update(passwordResetTokens)
      .set({ usedAt: nowIso })
      .where(eq(passwordResetTokens.id, tokenRow.id));
    await db
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, dbUser.id));

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        updatedAt: nowIso,
      })
      .where(eq(users.id, dbUser.id));

    // Invalidate any stored sessions after a successful reset
    await db.delete(userSessions).where(eq(userSessions.userId, dbUser.id));

    return NextResponse.json(
      { message: 'Password has been reset. You can now log in.' },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error resetting password:', err);
    return NextResponse.json(
      { message: 'An error occurred while resetting the password.' },
      { status: 500 },
    );
  }
};
