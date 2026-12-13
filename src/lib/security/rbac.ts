import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from './token';
import { validateApiKey, extractRawApiKey } from './apiKeys';
import { isSetupRequestAuthorized } from './setupToken';
import db from '@/lib/db';
import { users, modelStats } from '@/lib/db/schema';
import { eq, gte, and, sql } from 'drizzle-orm';
import configManager from '@/lib/config';
import {
  getExpectedApiKey,
  getTrustedClientIp,
  isApiKeyAuthorized,
  isLoopbackIp,
  isSingleUserAuthRequired,
} from './clientIp';

export interface ModelLimitConfig {
  tokenLimit5h?: number | null;
  tokenLimitWeekly?: number | null;
  tokenLimitPerDay?: number | null;
  maxTokensPerRequest?: number | null;
}

export interface ModelWindowUsage {
  tokensLast5h: number;
  tokensLast24h: number;
  tokensWeekly: number;
}

export interface AuthUser {
  id: string;
  username: string;
  displayName?: string | null;
  role: 'admin' | 'member' | 'guest';
  allowedProviders?: string[];
  allowedModels?: string[];
  modelLimits?: Record<string, ModelLimitConfig>;
  tokenLimit5h?: number | null;
  tokenLimitWeekly?: number | null;
  tokenLimitPerDay?: number | null;
  tokenLimitPerMonth?: number | null;
  maxTokensPerRequest?: number | null;
  qualityModeTokenLimit?: number | null;
  apiKeyId?: string;
}

/**
 * Intersect two permission lists (provider or model allowlists) so an API key
 * can never grant broader access than its owner account permits.
 */
export function intersectPermissions(
  ownerAllowed?: string[] | null,
  requestedAllowed?: string[] | null,
): string[] {
  const ownerList =
    Array.isArray(ownerAllowed) && ownerAllowed.length > 0
      ? ownerAllowed
      : ['*'];
  const requestedList =
    Array.isArray(requestedAllowed) && requestedAllowed.length > 0
      ? requestedAllowed
      : ['*'];

  if (ownerList.includes('*')) {
    return requestedList;
  }
  if (requestedList.includes('*')) {
    return ownerList;
  }

  const ownerSet = new Set(ownerList);
  return requestedList.filter((item) => ownerSet.has(item));
}

/**
 * Clamp a nullable token limit so an API key cannot exceed its owner's cap.
 */
export function clampTokenLimit(
  ownerLimit?: number | null,
  keyLimit?: number | null,
): number | null {
  const validOwner =
    typeof ownerLimit === 'number' &&
    Number.isFinite(ownerLimit) &&
    ownerLimit > 0
      ? ownerLimit
      : null;
  const validKey =
    typeof keyLimit === 'number' && Number.isFinite(keyLimit) && keyLimit > 0
      ? keyLimit
      : null;

  if (validOwner !== null && validKey !== null) {
    return Math.min(validOwner, validKey);
  }
  return validOwner ?? validKey;
}

function extractSessionToken(req: NextRequest | Request): string | undefined {
  if ('cookies' in req && typeof (req as any).cookies?.get === 'function') {
    const cookieVal = (req as any).cookies.get('vane_session')?.value;
    if (cookieVal) return cookieVal;
  } else if (req.headers && typeof req.headers.get === 'function') {
    const cookieHeader = req.headers.get('cookie') || '';
    const match = cookieHeader.match(/(?:^|;\s*)vane_session=([^;]+)/);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return undefined;
      }
    }
  }

  if (req.headers && typeof req.headers.get === 'function') {
    const authHeader = req.headers.get('authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
  }

  return undefined;
}

function isLocalLoopbackRequest(req: NextRequest | Request): boolean {
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientInfo = getTrustedClientIp(
    req,
    Array.isArray(trustedProxies) ? trustedProxies : [],
  );
  return !clientInfo.isTrustedProxy && isLoopbackIp(clientInfo.ip);
}

/**
 * Resolve authenticated user from request cookie, bearer token, API Key, or single-user virtual admin
 */
export async function resolveRequestUser(
  req: NextRequest | Request,
): Promise<AuthUser | null> {
  const instanceMode = configManager.getConfig('instanceMode', 'single');
  const globalQualityLimit = configManager.getConfig(
    'globalLimits.qualityModeMaxTokens',
    75000,
  );

  // Check if request is authenticated using an API Key (vane_sk_...)
  const rawApiKey = extractRawApiKey(req);
  if (rawApiKey) {
    const keyValidation = await validateApiKey(rawApiKey);
    if (keyValidation.success && keyValidation.user && keyValidation.key) {
      const u = keyValidation.user;
      const k = keyValidation.key;
      const isOwnerAdmin = u.role === 'admin';
      return {
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        role: (u.role as any) || 'member',
        allowedProviders: isOwnerAdmin
          ? k.allowedProviders || ['*']
          : intersectPermissions(u.allowedProviders, k.allowedProviders),
        allowedModels: isOwnerAdmin
          ? k.allowedModels || ['*']
          : intersectPermissions(u.allowedModels, k.allowedModels),
        modelLimits: (u as any).modelLimits || {},
        tokenLimit5h: u.tokenLimit5h,
        tokenLimitWeekly: u.tokenLimitWeekly,
        tokenLimitPerDay: isOwnerAdmin
          ? (k.tokenLimitPerDay ?? u.tokenLimitPerDay)
          : clampTokenLimit(u.tokenLimitPerDay, k.tokenLimitPerDay),
        tokenLimitPerMonth: u.tokenLimitPerMonth,
        maxTokensPerRequest: u.maxTokensPerRequest,
        qualityModeTokenLimit: globalQualityLimit,
        apiKeyId: k.id,
      };
    }
    // Invalid or inactive explicit API key must not fall back to guest or session
    return null;
  }

  // In Single-User mode, enforce authentication only when required by policy
  // (global API_KEY configured, or network exposure enabled with an admin password on non-loopback).
  if (instanceMode === 'single') {
    const virtualSingleAdmin: AuthUser = {
      id: 'admin',
      username: 'admin',
      displayName: 'Administrator',
      role: 'admin',
      allowedProviders: ['*'],
      allowedModels: ['*'],
      modelLimits: configManager.getConfig('globalLimits.modelLimits', {}),
      tokenLimit5h: null,
      tokenLimitWeekly: null,
      tokenLimitPerDay: null,
      tokenLimitPerMonth: null,
      maxTokensPerRequest: null,
      qualityModeTokenLimit: globalQualityLimit,
    };

    const expectedKey = getExpectedApiKey();
    if (expectedKey && isApiKeyAuthorized(req, expectedKey)) {
      return virtualSingleAdmin;
    }

    const authRequired = isSingleUserAuthRequired({
      isLocal: isLocalLoopbackRequest(req),
      exposeToNetwork: Boolean(
        configManager.getConfig('network.exposeToNetwork', false),
      ),
      hasAdminPassword: Boolean(
        configManager.getConfig('auth.adminPasswordHash'),
      ),
      hasEnvApiKey: Boolean(expectedKey),
    });

    if (!authRequired) {
      return virtualSingleAdmin;
    }

    const sessionToken = extractSessionToken(req);
    if (sessionToken) {
      const payload = await verifySessionToken(sessionToken);
      if (payload && payload.userId === 'admin' && payload.role === 'admin') {
        return virtualSingleAdmin;
      }
    }

    return null;
  }

  // Multi-User mode: check session cookie or Bearer token
  const token = extractSessionToken(req);

  if (token) {
    const payload = await verifySessionToken(token);
    if (payload && payload.userId) {
      // Legacy config-based admin fallback is permitted only if no DB admin exists
      // and an explicit admin password hash is configured.
      if (payload.userId === 'admin') {
        const hasAdminPassword = Boolean(
          configManager.getConfig('auth.adminPasswordHash'),
        );
        const dbAdmin = await db.query.users.findFirst({
          where: eq(users.role, 'admin'),
        });
        if (hasAdminPassword && !dbAdmin && payload.role === 'admin') {
          return {
            id: 'admin',
            username: payload.username || 'admin',
            displayName: 'Administrator',
            role: 'admin',
            allowedProviders: ['*'],
            allowedModels: ['*'],
            modelLimits: configManager.getConfig(
              'globalLimits.modelLimits',
              {},
            ),
            tokenLimit5h: null,
            tokenLimitWeekly: null,
            tokenLimitPerDay: null,
            tokenLimitPerMonth: null,
            maxTokensPerRequest: null,
            qualityModeTokenLimit: globalQualityLimit,
          };
        }
        return null;
      }

      const dbUser = await db.query.users.findFirst({
        where: eq(users.id, payload.userId),
      });

      if (dbUser && dbUser.status === 'active') {
        return {
          id: dbUser.id,
          username: dbUser.username,
          displayName: dbUser.displayName,
          role: dbUser.role as 'admin' | 'member' | 'guest',
          allowedProviders: dbUser.allowedProviders || ['*'],
          allowedModels: dbUser.allowedModels || ['*'],
          modelLimits: dbUser.modelLimits || {},
          tokenLimit5h: dbUser.tokenLimit5h,
          tokenLimitWeekly: dbUser.tokenLimitWeekly,
          tokenLimitPerDay: dbUser.tokenLimitPerDay,
          tokenLimitPerMonth: dbUser.tokenLimitPerMonth,
          maxTokensPerRequest: dbUser.maxTokensPerRequest,
          qualityModeTokenLimit: globalQualityLimit,
        };
      }
    }
  }

  // If unauthenticated, check if guest access is enabled
  const allowGuests = configManager.getConfig(
    'guestSettings.allowGuestAccess',
    false,
  );
  if (allowGuests) {
    const guestLimit5h = configManager.getConfig(
      'guestSettings.tokenLimit5h',
      20000,
    );
    const guestLimitWeekly = configManager.getConfig(
      'guestSettings.tokenLimitWeekly',
      100000,
    );
    const guestLimitDay = configManager.getConfig(
      'guestSettings.tokenLimitPerDay',
      50000,
    );
    const guestMaxPerReq = configManager.getConfig(
      'guestSettings.maxTokensPerRequest',
      4096,
    );
    const guestQualityLimit = configManager.getConfig(
      'guestSettings.qualityModeMaxTokens',
      35000,
    );
    const guestProviders = configManager.getConfig(
      'guestSettings.allowedProviders',
      ['*'],
    );
    const guestModels = configManager.getConfig('guestSettings.allowedModels', [
      '*',
    ]);
    const guestModelLimits = configManager.getConfig(
      'guestSettings.modelLimits',
      {},
    );

    return {
      id: 'guest',
      username: 'guest',
      displayName: 'Guest',
      role: 'guest',
      allowedProviders: guestProviders,
      allowedModels: guestModels,
      modelLimits: guestModelLimits,
      tokenLimit5h: guestLimit5h,
      tokenLimitWeekly: guestLimitWeekly,
      tokenLimitPerDay: guestLimitDay,
      tokenLimitPerMonth: null,
      maxTokensPerRequest: guestMaxPerReq,
      qualityModeTokenLimit: guestQualityLimit,
    };
  }

  return null;
}

/**
 * Require administrator privileges for an API route handler (Defense-in-depth)
 */
export async function requireAdmin(
  req: NextRequest,
): Promise<{ user: AuthUser } | NextResponse> {
  const user = await resolveRequestUser(req);
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      {
        error: 'Forbidden',
        message: 'Access requires administrator privileges.',
      },
      { status: 403 },
    );
  }

  return { user };
}

/**
 * Defense-in-depth guard for first-run setup routes.
 */
export function requireSetupAccess(req: NextRequest): NextResponse | null {
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const authorized = isSetupRequestAuthorized(
    req,
    Array.isArray(trustedProxies) ? trustedProxies : [],
  );
  if (!authorized) {
    return NextResponse.json(
      {
        error: 'Unauthorized',
        message: 'First-run setup verification required.',
      },
      { status: 401 },
    );
  }
  return null;
}

/**
 * Enforce rolling token quotas for non-admin users, returning a 429 Response if exceeded.
 */
export async function enforceTokenQuota(
  user: AuthUser | null | undefined,
  modelKey?: string,
): Promise<Response | null> {
  if (!user || user.role === 'admin') {
    return null;
  }

  const usage = await checkTokenUsage(user, modelKey);
  if (usage.limit5hExceeded) {
    return Response.json(
      {
        message: `5-hour token limit exceeded (${usage.tokensLast5h.toLocaleString()} / ${user.tokenLimit5h?.toLocaleString()}). Please try again later.`,
      },
      { status: 429 },
    );
  }
  if (usage.limitWeeklyExceeded) {
    return Response.json(
      {
        message: `Weekly token limit exceeded (${usage.tokensWeekly.toLocaleString()} / ${user.tokenLimitWeekly?.toLocaleString()}).`,
      },
      { status: 429 },
    );
  }
  if (usage.dayLimitExceeded) {
    return Response.json(
      {
        message: `Daily token limit exceeded (${usage.tokensLast24h.toLocaleString()} / ${user.tokenLimitPerDay?.toLocaleString()}).`,
      },
      { status: 429 },
    );
  }
  if (usage.monthLimitExceeded) {
    return Response.json(
      {
        message: `Monthly token limit exceeded (${usage.tokensThisMonth.toLocaleString()} / ${user.tokenLimitPerMonth?.toLocaleString()}).`,
      },
      { status: 429 },
    );
  }
  if (usage.modelLimit5hExceeded) {
    return Response.json(
      {
        message: `5-hour token limit for model "${modelKey}" exceeded (${usage.modelTokensLast5h?.toLocaleString()} / ${usage.effectiveModelLimit5h?.toLocaleString()}). Please try again later.`,
      },
      { status: 429 },
    );
  }
  if (usage.modelLimitWeeklyExceeded) {
    return Response.json(
      {
        message: `Weekly token limit for model "${modelKey}" exceeded (${usage.modelTokensWeekly?.toLocaleString()} / ${usage.effectiveModelLimitWeekly?.toLocaleString()}).`,
      },
      { status: 429 },
    );
  }
  if (usage.modelLimitDayExceeded) {
    return Response.json(
      {
        message: `Daily token limit for model "${modelKey}" exceeded (${usage.modelTokensLast24h?.toLocaleString()} / ${usage.effectiveModelLimitPerDay?.toLocaleString()}).`,
      },
      { status: 429 },
    );
  }

  return null;
}

/**
 * Require verified setup access before setup completion, or admin privileges afterwards.
 */
export async function requireSetupOrAdmin(
  req: NextRequest,
): Promise<{ user: AuthUser } | NextResponse> {
  if (!configManager.isSetupComplete()) {
    const setupError = requireSetupAccess(req);
    if (setupError) {
      return setupError;
    }
    return {
      user: {
        id: 'admin',
        username: 'admin',
        displayName: 'Administrator',
        role: 'admin',
      },
    };
  }

  return requireAdmin(req);
}

/**
 * Verify if user is permitted to use a specific provider
 */
export function canAccessProvider(
  user: AuthUser,
  providerId?: string,
): boolean {
  if (!providerId) return false;
  if (user.role === 'admin') return true;
  if (!user.allowedProviders || user.allowedProviders.length === 0)
    return false;
  return (
    user.allowedProviders.includes('*') ||
    user.allowedProviders.includes(providerId)
  );
}

/**
 * Verify if user is permitted to use a specific model
 */
export function canAccessModel(user: AuthUser, modelKey?: string): boolean {
  if (!modelKey) return false;

  const disabledModels: string[] =
    configManager.getConfig('disabledModels', []) || [];
  if (Array.isArray(disabledModels) && disabledModels.includes(modelKey)) {
    return false;
  }

  if (user.role === 'admin') return true;
  if (!user.allowedModels || user.allowedModels.length === 0) return false;
  return (
    user.allowedModels.includes('*') || user.allowedModels.includes(modelKey)
  );
}

const hasNumericLimit = (val: unknown): val is number =>
  typeof val === 'number' && Number.isFinite(val) && val >= 0;

/**
 * Resolve effective general token limits for a user (falling back to globalLimits for non-admins)
 */
export function resolveEffectiveLimits(user: AuthUser): {
  tokenLimit5h: number | null;
  tokenLimitWeekly: number | null;
  tokenLimitPerDay: number | null;
  tokenLimitPerMonth: number | null;
  maxTokensPerRequest: number | null;
} {
  const isAdmin = user.role === 'admin';
  const globalLimits = configManager.getConfig('globalLimits', null);

  return {
    tokenLimit5h:
      user.tokenLimit5h ??
      (isAdmin ? null : (globalLimits?.tokenLimit5h ?? null)),
    tokenLimitWeekly:
      user.tokenLimitWeekly ??
      (isAdmin ? null : (globalLimits?.tokenLimitWeekly ?? null)),
    tokenLimitPerDay:
      user.tokenLimitPerDay ??
      (isAdmin ? null : (globalLimits?.tokenLimitPerDay ?? null)),
    tokenLimitPerMonth:
      user.tokenLimitPerMonth ??
      (isAdmin ? null : (globalLimits?.tokenLimitPerMonth ?? null)),
    maxTokensPerRequest:
      user.maxTokensPerRequest ??
      (isAdmin ? null : (globalLimits?.maxTokensPerRequest ?? null)),
  };
}

/**
 * Resolve effective per-model token limits for a user (merging user overrides with globalLimits.modelLimits)
 */
export function resolveEffectiveModelLimits(
  user: AuthUser,
): Record<string, ModelLimitConfig> {
  const isAdmin = user.role === 'admin';
  const globalModelLimits = (configManager.getConfig(
    'globalLimits.modelLimits',
    {},
  ) || {}) as Record<string, ModelLimitConfig>;
  const userModelLimits = (user.modelLimits || {}) as Record<
    string,
    ModelLimitConfig
  >;

  const allModelKeys = new Set<string>([
    ...Object.keys(userModelLimits),
    ...Object.keys(globalModelLimits),
  ]);

  const resolved: Record<string, ModelLimitConfig> = {};

  for (const key of allModelKeys) {
    const userLimit = userModelLimits[key];
    const globalLimit = globalModelLimits[key];

    const tokenLimit5h =
      userLimit?.tokenLimit5h ?? globalLimit?.tokenLimit5h ?? null;
    const tokenLimitWeekly =
      userLimit?.tokenLimitWeekly ?? globalLimit?.tokenLimitWeekly ?? null;
    const tokenLimitPerDay =
      userLimit?.tokenLimitPerDay ?? globalLimit?.tokenLimitPerDay ?? null;
    const maxTokensPerRequest =
      userLimit?.maxTokensPerRequest ??
      globalLimit?.maxTokensPerRequest ??
      null;

    if (
      hasNumericLimit(tokenLimit5h) ||
      hasNumericLimit(tokenLimitWeekly) ||
      hasNumericLimit(tokenLimitPerDay) ||
      hasNumericLimit(maxTokensPerRequest)
    ) {
      resolved[key] = {
        ...(hasNumericLimit(tokenLimit5h) ? { tokenLimit5h } : {}),
        ...(hasNumericLimit(tokenLimitWeekly) ? { tokenLimitWeekly } : {}),
        ...(hasNumericLimit(tokenLimitPerDay) ? { tokenLimitPerDay } : {}),
        ...(hasNumericLimit(maxTokensPerRequest)
          ? { maxTokensPerRequest }
          : {}),
      };
    }
  }

  return resolved;
}

async function aggregateTokenUsage(user: AuthUser): Promise<{
  tokensLast5h: number;
  tokensWeekly: number;
  tokensLast24h: number;
  tokensThisMonth: number;
  byModel: Record<string, ModelWindowUsage & { tokensThisMonth: number }>;
}> {
  const now = new Date();
  const fiveHoursAgo = new Date(
    now.getTime() - 5 * 60 * 60 * 1000,
  ).toISOString();
  const sevenDaysAgo = new Date(
    now.getTime() - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();
  const twentyFourHoursAgo = new Date(
    now.getTime() - 24 * 60 * 60 * 1000,
  ).toISOString();
  const startOfMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
  ).toISOString();
  const queryStart = sevenDaysAgo < startOfMonth ? sevenDaysAgo : startOfMonth;

  let tokensLast5h = 0;
  let tokensWeekly = 0;
  let tokensLast24h = 0;
  let tokensThisMonth = 0;
  const byModel: Record<
    string,
    ModelWindowUsage & { tokensThisMonth: number }
  > = {};

  try {
    const isSingleUserOrAdmin = user.role === 'admin' || user.id === 'admin';
    const whereClause = isSingleUserOrAdmin
      ? gte(modelStats.createdAt, queryStart)
      : and(
          eq(modelStats.userId, user.id),
          gte(modelStats.createdAt, queryStart),
        );

    const records = await db.query.modelStats.findMany({
      where: whereClause,
      columns: {
        modelKey: true,
        totalTokens: true,
        createdAt: true,
      },
    });

    for (const record of records) {
      const tokens = record.totalTokens || 0;
      const createdAt = record.createdAt;
      const mKey = record.modelKey;

      let modelEntry = mKey ? byModel[mKey] : undefined;
      if (mKey && !modelEntry) {
        modelEntry = {
          tokensLast5h: 0,
          tokensLast24h: 0,
          tokensWeekly: 0,
          tokensThisMonth: 0,
        };
        byModel[mKey] = modelEntry;
      }

      if (createdAt >= fiveHoursAgo) {
        tokensLast5h += tokens;
        if (modelEntry) modelEntry.tokensLast5h += tokens;
      }
      if (createdAt >= sevenDaysAgo) {
        tokensWeekly += tokens;
        if (modelEntry) modelEntry.tokensWeekly += tokens;
      }
      if (createdAt >= twentyFourHoursAgo) {
        tokensLast24h += tokens;
        if (modelEntry) modelEntry.tokensLast24h += tokens;
      }
      if (createdAt >= startOfMonth) {
        tokensThisMonth += tokens;
        if (modelEntry) modelEntry.tokensThisMonth += tokens;
      }
    }
  } catch (err) {
    console.error('Error calculating token usage:', err);
  }

  return {
    tokensLast5h,
    tokensWeekly,
    tokensLast24h,
    tokensThisMonth,
    byModel,
  };
}

/**
 * Calculate token usage for user across multiple rolling windows: 5h, 7d (weekly), 24h, 30d
 * Optionally computes model-specific token usage and checks model quotas.
 */
export async function checkTokenUsage(
  user: AuthUser,
  modelKey?: string,
): Promise<{
  tokensLast5h: number;
  tokensWeekly: number;
  tokensLast24h: number;
  tokensThisMonth: number;
  limit5hExceeded: boolean;
  limitWeeklyExceeded: boolean;
  dayLimitExceeded: boolean;
  monthLimitExceeded: boolean;
  modelTokensLast5h?: number;
  modelTokensWeekly?: number;
  modelTokensLast24h?: number;
  modelTokensThisMonth?: number;
  modelLimit5hExceeded?: boolean;
  modelLimitWeeklyExceeded?: boolean;
  modelLimitDayExceeded?: boolean;
  effectiveModelLimit5h?: number | null;
  effectiveModelLimitWeekly?: number | null;
  effectiveModelLimitPerDay?: number | null;
}> {
  const {
    tokensLast5h,
    tokensWeekly,
    tokensLast24h,
    tokensThisMonth,
    byModel,
  } = await aggregateTokenUsage(user);

  const modelStatsEntry = modelKey ? byModel[modelKey] : undefined;
  const modelTokensLast5h = modelStatsEntry?.tokensLast5h || 0;
  const modelTokensWeekly = modelStatsEntry?.tokensWeekly || 0;
  const modelTokensLast24h = modelStatsEntry?.tokensLast24h || 0;
  const modelTokensThisMonth = modelStatsEntry?.tokensThisMonth || 0;

  const isAdmin = user.role === 'admin';
  const effectiveLimits = resolveEffectiveLimits(user);

  const limit5hExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveLimits.tokenLimit5h) &&
    tokensLast5h >= effectiveLimits.tokenLimit5h,
  );
  const limitWeeklyExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveLimits.tokenLimitWeekly) &&
    tokensWeekly >= effectiveLimits.tokenLimitWeekly,
  );
  const dayLimitExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveLimits.tokenLimitPerDay) &&
    tokensLast24h >= effectiveLimits.tokenLimitPerDay,
  );
  const monthLimitExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveLimits.tokenLimitPerMonth) &&
    tokensThisMonth >= effectiveLimits.tokenLimitPerMonth,
  );

  // Model-specific quota resolution
  const effectiveModelLimits = resolveEffectiveModelLimits(user);
  const modelLimit = modelKey ? effectiveModelLimits[modelKey] : undefined;

  const effectiveModelLimit5h = isAdmin
    ? null
    : (modelLimit?.tokenLimit5h ?? null);
  const effectiveModelLimitWeekly = isAdmin
    ? null
    : (modelLimit?.tokenLimitWeekly ?? null);
  const effectiveModelLimitPerDay = isAdmin
    ? null
    : (modelLimit?.tokenLimitPerDay ?? null);

  const modelLimit5hExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveModelLimit5h) &&
    modelTokensLast5h >= effectiveModelLimit5h,
  );
  const modelLimitWeeklyExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveModelLimitWeekly) &&
    modelTokensWeekly >= effectiveModelLimitWeekly,
  );
  const modelLimitDayExceeded = Boolean(
    !isAdmin &&
    hasNumericLimit(effectiveModelLimitPerDay) &&
    modelTokensLast24h >= effectiveModelLimitPerDay,
  );

  return {
    tokensLast5h,
    tokensWeekly,
    tokensLast24h,
    tokensThisMonth,
    limit5hExceeded,
    limitWeeklyExceeded,
    dayLimitExceeded,
    monthLimitExceeded,
    modelTokensLast5h,
    modelTokensWeekly,
    modelTokensLast24h,
    modelTokensThisMonth,
    modelLimit5hExceeded,
    modelLimitWeeklyExceeded,
    modelLimitDayExceeded,
    effectiveModelLimit5h,
    effectiveModelLimitWeekly,
    effectiveModelLimitPerDay,
  };
}

/**
 * Return complete token usage breakdown (global + per-model) and effective limits for UI presentation
 */
export async function getUserUsageAndLimitsSummary(user: AuthUser): Promise<{
  effectiveLimits: ReturnType<typeof resolveEffectiveLimits>;
  effectiveModelLimits: Record<string, ModelLimitConfig>;
  modelUsage: Record<string, ModelWindowUsage>;
  tokenStats: Awaited<ReturnType<typeof checkTokenUsage>>;
}> {
  const aggregated = await aggregateTokenUsage(user);
  const effectiveLimits = resolveEffectiveLimits(user);
  const effectiveModelLimits = resolveEffectiveModelLimits(user);
  const isAdmin = user.role === 'admin';

  const modelUsage: Record<string, ModelWindowUsage> = {};
  for (const [mKey, stats] of Object.entries(aggregated.byModel)) {
    modelUsage[mKey] = {
      tokensLast5h: stats.tokensLast5h,
      tokensLast24h: stats.tokensLast24h,
      tokensWeekly: stats.tokensWeekly,
    };
  }

  const tokenStats = {
    tokensLast5h: aggregated.tokensLast5h,
    tokensWeekly: aggregated.tokensWeekly,
    tokensLast24h: aggregated.tokensLast24h,
    tokensThisMonth: aggregated.tokensThisMonth,
    limit5hExceeded: Boolean(
      !isAdmin &&
      hasNumericLimit(effectiveLimits.tokenLimit5h) &&
      aggregated.tokensLast5h >= effectiveLimits.tokenLimit5h,
    ),
    limitWeeklyExceeded: Boolean(
      !isAdmin &&
      hasNumericLimit(effectiveLimits.tokenLimitWeekly) &&
      aggregated.tokensWeekly >= effectiveLimits.tokenLimitWeekly,
    ),
    dayLimitExceeded: Boolean(
      !isAdmin &&
      hasNumericLimit(effectiveLimits.tokenLimitPerDay) &&
      aggregated.tokensLast24h >= effectiveLimits.tokenLimitPerDay,
    ),
    monthLimitExceeded: Boolean(
      !isAdmin &&
      hasNumericLimit(effectiveLimits.tokenLimitPerMonth) &&
      aggregated.tokensThisMonth >= effectiveLimits.tokenLimitPerMonth,
    ),
    modelTokensLast5h: 0,
    modelTokensWeekly: 0,
    modelTokensLast24h: 0,
    modelTokensThisMonth: 0,
    modelLimit5hExceeded: false,
    modelLimitWeeklyExceeded: false,
    modelLimitDayExceeded: false,
    effectiveModelLimit5h: null,
    effectiveModelLimitWeekly: null,
    effectiveModelLimitPerDay: null,
  };

  return {
    effectiveLimits,
    effectiveModelLimits,
    modelUsage,
    tokenStats,
  };
}
