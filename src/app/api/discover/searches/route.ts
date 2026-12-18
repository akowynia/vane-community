export const dynamic = 'force-dynamic';

import { eq, desc } from 'drizzle-orm';
import crypto from 'crypto';
import { z } from 'zod';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverCustomSearches } from '@/lib/db/schema';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import configManager from '@/lib/config';
import { isValidCountryCode } from '@/lib/discover/catalog';
import { planCustomSearchQueries } from '@/lib/discover/queryPlanner';
import { checkDiscoverRateLimit } from '@/lib/discover/rateLimit';
import {
  executeCustomSearch,
  getUserDiscoverPreferences,
} from '@/lib/discover/service';

const MAX_CUSTOM_SEARCHES_PER_USER = 15;

const createSearchSchema = z.object({
  prompt: z.string().trim().min(2).max(500),
  country: z.string().optional(),
  save: z.boolean().optional().default(true),
  chatModel: z
    .object({
      providerId: z.string().optional(),
      key: z.string().optional(),
    })
    .optional()
    .nullable(),
});

export const GET = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !actor.user) {
      return Response.json(
        {
          searches: [],
          canPersist: false,
          message: 'Authentication required.',
        },
        { status: 401 },
      );
    }

    if (!actor.persistentUserId) {
      return Response.json(
        { searches: [], canPersist: false },
        { status: 200 },
      );
    }

    const rows = await db.query.discoverCustomSearches.findMany({
      where: eq(discoverCustomSearches.userId, actor.persistentUserId),
      orderBy: [desc(discoverCustomSearches.updatedAt)],
    });

    return Response.json(
      {
        searches: rows,
        canPersist: actor.canPersist,
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error listing custom searches:', err?.message || err);
    return Response.json(
      { message: 'Failed to load custom searches.', searches: [] },
      { status: 500 },
    );
  }
};

export const POST = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (
      instanceMode === 'multi' &&
      (!actor.user || actor.user.role === 'guest')
    ) {
      return Response.json(
        { message: 'Sign in required to run custom Discover searches.' },
        { status: 401 },
      );
    }

    const rate = checkDiscoverRateLimit(actor.rateLimitKey, 'discover_search');
    if (!rate.allowed) {
      return Response.json(
        { message: 'Too many search requests. Please wait a moment.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds || 10) },
        },
      );
    }

    const body = await req.json();
    const parsed = createSearchSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          message:
            'Please enter a valid search description (2-500 characters).',
        },
        { status: 400 },
      );
    }

    const prefs = await getUserDiscoverPreferences(actor.persistentUserId);
    const upperCountry = (parsed.data.country || '').toUpperCase();
    const country = isValidCountryCode(upperCountry)
      ? upperCountry
      : prefs.country;

    const searchId = crypto.randomUUID();
    const plan = await planCustomSearchQueries({
      prompt: parsed.data.prompt,
      country,
      user: actor.user,
      chatModel: parsed.data.chatModel,
    });

    const results = await executeCustomSearch({
      queries: plan.queries,
      country,
      searchId,
      label: plan.label,
    });

    const now = new Date().toISOString();
    const shouldPersist =
      actor.canPersist &&
      Boolean(actor.persistentUserId) &&
      parsed.data.save !== false;

    const searchItem = {
      id: searchId,
      userId: actor.persistentUserId || 'guest',
      prompt: parsed.data.prompt,
      label: plan.label,
      queries: plan.queries,
      country,
      results,
      lastSearchedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    if (shouldPersist && actor.persistentUserId) {
      const existing = await db.query.discoverCustomSearches.findMany({
        where: eq(discoverCustomSearches.userId, actor.persistentUserId),
        columns: { id: true },
      });

      if (existing.length >= MAX_CUSTOM_SEARCHES_PER_USER) {
        return Response.json(
          {
            message: `Maximum limit of ${MAX_CUSTOM_SEARCHES_PER_USER} saved searches reached. Remove one to add another.`,
          },
          { status: 400 },
        );
      }

      await db.insert(discoverCustomSearches).values(searchItem);
    }

    return Response.json(
      {
        search: searchItem,
        persisted: shouldPersist,
        usedLlm: plan.usedLlm,
      },
      { status: shouldPersist ? 201 : 200 },
    );
  } catch (err: any) {
    console.error('Error executing custom search:', err?.message || err);
    return Response.json(
      { message: 'Failed to execute custom search.' },
      { status: 500 },
    );
  }
};
