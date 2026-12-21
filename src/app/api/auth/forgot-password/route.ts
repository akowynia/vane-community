export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'node:crypto';
import { eq, or } from 'drizzle-orm';
import db from '@/lib/db';
import { users, passwordResetTokens } from '@/lib/db/schema';
import configManager from '@/lib/config';
import { sendEmail, isSmtpConfigured } from '@/lib/security/email';
import {
  checkPasswordResetRateLimit,
  recordPasswordResetRequest,
} from '@/lib/security/rateLimiter';
import { getTrustedClientIp } from '@/lib/security/clientIp';

const ForgotPasswordSchema = z.object({
  usernameOrEmail: z.string().min(3).max(255),
});

// Reset links stay valid for 30 minutes
const RESET_TOKEN_TTL_MINUTES = 30;

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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

  if (!isSmtpConfigured()) {
    // Checked before recording the request so misconfigured instances do not
    // burn the caller's rate-limit window, but after the rate limiter itself.
    return NextResponse.json(
      {
        message:
          'Password reset by email is not configured. Ask an administrator to enable it in Access Control.',
      },
      { status: 400 },
    );
  }

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = ForgotPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { message: 'Enter your username or email address.' },
        { status: 400 },
      );
    }

    recordPasswordResetRequest(clientIp);

    const identifier = parsed.data.usernameOrEmail.trim().toLowerCase();

    // Throttle per-identifier as well to stop targeted email bombing
    recordPasswordResetRequest(`id:${identifier}`);
    const identifierLimit = checkPasswordResetRateLimit(`id:${identifier}`);
    if (!identifierLimit.allowed) {
      // Same generic response: never reveal throttling details per account
      return NextResponse.json(
        {
          message:
            'If the account exists and has an email address, a reset link has been sent.',
        },
        { status: 200 },
      );
    }

    const dbUser = await db.query.users.findFirst({
      where: or(eq(users.username, identifier), eq(users.email, identifier)),
    });

    // Do not leak whether the account exists or has an email address
    if (
      !dbUser ||
      dbUser.status !== 'active' ||
      !dbUser.email ||
      dbUser.email.trim() === ''
    ) {
      return NextResponse.json(
        {
          message:
            'If the account exists and has an email address, a reset link has been sent.',
        },
        { status: 200 },
      );
    }

    // One active reset token per user: drop any previous unused tokens
    await db
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, dbUser.id));

    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + RESET_TOKEN_TTL_MINUTES * 60 * 1000,
    );

    await db.insert(passwordResetTokens).values({
      id: crypto.randomUUID(),
      userId: dbUser.id,
      tokenHash: hashResetToken(token),
      expiresAt: expiresAt.toISOString(),
      usedAt: null,
      createdAt: now.toISOString(),
    });

    const resetUrl = `${req.nextUrl.origin}/reset-password?token=${token}`;
    const safeDisplayName = escapeHtml(dbUser.displayName || dbUser.username);
    const safeUsername = escapeHtml(dbUser.username);
    const safeResetUrl = escapeHtml(resetUrl);

    const sendResult = await sendEmail({
      to: dbUser.email,
      subject: 'Vane password reset',
      text:
        `Hello ${dbUser.displayName || dbUser.username},\n\n` +
        `A password reset was requested for your account "${dbUser.username}".\n\n` +
        `Open the link below to set a new password (valid for ${RESET_TOKEN_TTL_MINUTES} minutes):\n` +
        `${resetUrl}\n\n` +
        `If you did not request this, you can safely ignore this email.\n`,
      html:
        `<p>Hello ${safeDisplayName},</p>` +
        `<p>A password reset was requested for your account <strong>${safeUsername}</strong>.</p>` +
        `<p>Open the link below to set a new password (valid for ${RESET_TOKEN_TTL_MINUTES} minutes):</p>` +
        `<p><a href="${safeResetUrl}">${safeResetUrl}</a></p>` +
        `<p>If you did not request this, you can safely ignore this email.</p>`,
    });

    if (!sendResult.sent) {
      console.error('Failed to send password reset email:', sendResult.error);
    }

    return NextResponse.json(
      {
        message:
          'If the account exists and has an email address, a reset link has been sent.',
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error processing forgot-password request:', err);
    return NextResponse.json(
      { message: 'An error occurred while processing the request.' },
      { status: 500 },
    );
  }
};
