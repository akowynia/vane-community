export const dynamic = 'force-dynamic';

import { eq } from 'drizzle-orm';
import crypto from 'crypto';
import { z } from 'zod';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverPreferences } from '@/lib/db/schema';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import configManager from '@/lib/config';
import {
  DISCOVER_COUNTRIES,
  DISCOVER_TOPICS,
  isValidCountryCode,
  isValidTopic,
} from '@/lib/discover/catalog';
import {
  getMergedSourcesForUser,
  getUserDiscoverPreferences,
  invalidateDiscoverCacheForUser,
} from '@/lib/discover/service';

const updatePreferencesSchema = z.object({
  country: z.string().optional(),
  defaultTopic: z.string().optional(),
  disabledSourceIds: z.array(z.string().max(120)).max(200).optional(),
});

export const GET = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !actor.user) {
      return Response.json(
        { message: 'Authentication required.' },
        { status: 401 },
      );
    }
    const prefs = await getUserDiscoverPreferences(actor.persistentUserId);

    const params = new URL(req.url).searchParams;
    const rawCountry = (params.get('country') || '').toUpperCase();
    const activeCountry = isValidCountryCode(rawCountry)
      ? rawCountry
      : prefs.country;

    const { builtinSources, customSources } = await getMergedSourcesForUser(
      actor.persistentUserId,
      activeCountry,
    );

    return Response.json(
      {
        preferences: prefs,
        activeCountry,
        canPersist: actor.canPersist,
        countries: DISCOVER_COUNTRIES.map((c) => ({
          code: c.code,
          flag: c.flag,
          nameKey: c.nameKey,
        })),
        topics: DISCOVER_TOPICS,
        builtinSources,
        customSources,
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error fetching discover preferences:', err?.message || err);
    return Response.json(
      { message: 'Failed to load discover preferences.' },
      { status: 500 },
    );
  }
};

export const PUT = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);

    if (!actor.canPersist || !actor.persistentUserId) {
      return Response.json(
        { message: 'Authentication required to save preferences.' },
        { status: 401 },
      );
    }

    const body = await req.json();
    const parsed = updatePreferencesSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid preferences payload.' },
        { status: 400 },
      );
    }

    const current = await getUserDiscoverPreferences(actor.persistentUserId);

    const nextCountry =
      parsed.data.country &&
      isValidCountryCode(parsed.data.country.toUpperCase())
        ? (parsed.data.country.toUpperCase() as typeof current.country)
        : current.country;

    const nextTopic =
      parsed.data.defaultTopic &&
      isValidTopic(parsed.data.defaultTopic.toLowerCase())
        ? (parsed.data.defaultTopic.toLowerCase() as typeof current.defaultTopic)
        : current.defaultTopic;

    const nextDisabled =
      parsed.data.disabledSourceIds !== undefined
        ? Array.from(new Set(parsed.data.disabledSourceIds))
        : current.disabledSourceIds;

    const now = new Date().toISOString();
    const existing = await db.query.discoverPreferences.findFirst({
      where: eq(discoverPreferences.userId, actor.persistentUserId),
    });

    if (existing) {
      await db
        .update(discoverPreferences)
        .set({
          country: nextCountry,
          defaultTopic: nextTopic,
          disabledSourceIds: nextDisabled,
          updatedAt: now,
        })
        .where(eq(discoverPreferences.id, existing.id));
    } else {
      await db.insert(discoverPreferences).values({
        id: crypto.randomUUID(),
        userId: actor.persistentUserId,
        country: nextCountry,
        defaultTopic: nextTopic,
        disabledSourceIds: nextDisabled,
        updatedAt: now,
      });
    }

    invalidateDiscoverCacheForUser(actor.persistentUserId);

    return Response.json(
      {
        preferences: {
          country: nextCountry,
          defaultTopic: nextTopic,
          disabledSourceIds: nextDisabled,
        },
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error updating discover preferences:', err?.message || err);
    return Response.json(
      { message: 'Failed to update discover preferences.' },
      { status: 500 },
    );
  }
};
