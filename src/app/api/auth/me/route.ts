export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { users } from '@/lib/db/schema';
import {
  resolveRequestUser,
  getUserUsageAndLimitsSummary,
} from '@/lib/security/rbac';
import {
  getExpectedApiKey,
  getTrustedClientIp,
  isLoopbackIp,
  isSingleUserAuthRequired,
} from '@/lib/security/clientIp';
import configManager from '@/lib/config';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EmailUpdateSchema = z.object({
  email: z.string().max(255),
});

export const GET = async (req: NextRequest) => {
  try {
    const user = await resolveRequestUser(req);
    const instanceMode =
      configManager.getConfig('instanceMode', 'single') === 'multi'
        ? 'multi'
        : 'single';
    const exposeToNetwork = Boolean(
      configManager.getConfig('network.exposeToNetwork', false),
    );
    const hasAdminPassword = Boolean(
      configManager.getConfig('auth.adminPasswordHash'),
    );
    const hasEnvApiKey = Boolean(getExpectedApiKey());
    const trustedProxies = configManager.getConfig(
      'network.trustedProxies',
      [],
    );
    const clientInfo = getTrustedClientIp(
      req,
      Array.isArray(trustedProxies) ? trustedProxies : [],
    );
    const isLocal = !clientInfo.isTrustedProxy && isLoopbackIp(clientInfo.ip);

    const authRequired =
      !user &&
      (instanceMode === 'multi' ||
        isSingleUserAuthRequired({
          isLocal,
          exposeToNetwork,
          hasAdminPassword,
          hasEnvApiKey,
        }));

    if (!user) {
      return NextResponse.json(
        {
          authenticated: false,
          instanceMode,
          exposeToNetwork,
          hasAdminPassword,
          hasEnvApiKey,
          authRequired,
          user: null,
        },
        { status: 200 },
      );
    }

    const { effectiveLimits, effectiveModelLimits, modelUsage, tokenStats } =
      await getUserUsageAndLimitsSummary(user);

    // DB-backed accounts carry an optional email used for password recovery
    let userEmail: string | null = null;
    if (user.id !== 'admin' && user.id !== 'guest') {
      const dbUser = await db.query.users.findFirst({
        where: eq(users.id, user.id),
        columns: { email: true },
      });
      userEmail = dbUser?.email || null;
    }

    return NextResponse.json(
      {
        authenticated: user.role !== 'guest',
        instanceMode,
        exposeToNetwork,
        hasAdminPassword,
        hasEnvApiKey,
        authRequired,
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          email: userEmail,
          role: user.role,
          allowedProviders: user.allowedProviders,
          allowedModels: user.allowedModels,
          modelLimits: user.modelLimits || {},
          effectiveLimits,
          effectiveModelLimits,
          modelUsage,
          limitsEnforced: user.role !== 'admin',
          tokenLimit5h: user.tokenLimit5h,
          tokenLimitWeekly: user.tokenLimitWeekly,
          tokenLimitPerDay: user.tokenLimitPerDay,
          tokenLimitPerMonth: user.tokenLimitPerMonth,
          maxTokensPerRequest: user.maxTokensPerRequest,
          tokenStats,
        },
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error in /api/auth/me:', err);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 },
    );
  }
};

/**
 * Self-service email address update for the authenticated account.
 * The address is used solely for password recovery links.
 */
export const PATCH = async (req: NextRequest) => {
  try {
    const user = await resolveRequestUser(req);

    if (!user) {
      return NextResponse.json(
        { message: 'Authentication is required.' },
        { status: 401 },
      );
    }

    if (user.role === 'guest' || user.id === 'guest') {
      return NextResponse.json(
        { message: 'Guest accounts cannot set an email address.' },
        { status: 403 },
      );
    }

    if (user.id === 'admin') {
      return NextResponse.json(
        {
          message:
            'The config-backed administrator account cannot store an email address.',
        },
        { status: 400 },
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = EmailUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { message: 'Invalid email payload.' },
        { status: 400 },
      );
    }

    const email = parsed.data.email.trim().toLowerCase();

    if (email !== '' && !EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { message: 'Enter a valid email address.' },
        { status: 400 },
      );
    }

    if (email !== '') {
      const existing = await db.query.users.findFirst({
        where: eq(users.email, email),
      });
      if (existing && existing.id !== user.id) {
        return NextResponse.json(
          {
            message: 'This email address is already used by another account.',
          },
          { status: 409 },
        );
      }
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

    await db
      .update(users)
      .set({
        email: email === '' ? null : email,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, user.id));

    return NextResponse.json(
      {
        message: 'Email address saved.',
        email: email === '' ? null : email,
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error updating email address:', err);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 },
    );
  }
};
