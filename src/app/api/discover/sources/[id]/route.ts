export const dynamic = 'force-dynamic';

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverCustomSources } from '@/lib/db/schema';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import {
  extractDomainFromUrl,
  isValidCountryCode,
  isValidTopic,
} from '@/lib/discover/catalog';
import { checkDiscoverRateLimit } from '@/lib/discover/rateLimit';
import { invalidateDiscoverCacheForUser } from '@/lib/discover/service';

const updateSourceSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  enabled: z.boolean().optional(),
  country: z.string().optional(),
  topic: z.string().optional(),
});

export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    ensureDiscoverTables();
    const { id } = await params;
    const actor = await resolveDiscoverActor(req);

    if (!actor.canPersist || !actor.persistentUserId) {
      return Response.json(
        { message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const rate = checkDiscoverRateLimit(
      actor.rateLimitKey,
      'discover_source_mutate',
    );
    if (!rate.allowed) {
      return Response.json(
        { message: 'Too many requests.' },
        { status: 429 },
      );
    }

    const existing = await db.query.discoverCustomSources.findFirst({
      where: eq(discoverCustomSources.id, id),
    });

    if (!existing) {
      return Response.json({ message: 'Source not found.' }, { status: 404 });
    }

    if (existing.userId !== actor.persistentUserId) {
      return Response.json({ message: 'Forbidden.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = updateSourceSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ message: 'Invalid update payload.' }, { status: 400 });
    }

    const nextCountry =
      parsed.data.country &&
      isValidCountryCode(parsed.data.country.toUpperCase())
        ? parsed.data.country.toUpperCase()
        : existing.country;

    const lowerTopic = parsed.data.topic?.toLowerCase();
    const nextTopic =
      lowerTopic && isValidTopic(lowerTopic) && lowerTopic !== 'all'
        ? lowerTopic
        : existing.topic;

    const updatedAt = new Date().toISOString();
    const nextValues = {
      name: parsed.data.name ?? existing.name,
      enabled:
        parsed.data.enabled !== undefined
          ? parsed.data.enabled
          : existing.enabled,
      country: nextCountry,
      topic: nextTopic,
      updatedAt,
    };

    await db
      .update(discoverCustomSources)
      .set(nextValues)
      .where(eq(discoverCustomSources.id, id));

    invalidateDiscoverCacheForUser(actor.persistentUserId);

    return Response.json(
      {
        source: {
          ...existing,
          ...nextValues,
          domain: extractDomainFromUrl(existing.url),
          isCustom: true,
        },
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error updating custom source:', err?.message || err);
    return Response.json(
      { message: 'Failed to update custom source.' },
      { status: 500 },
    );
  }
};

export const DELETE = async (
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  try {
    ensureDiscoverTables();
    const { id } = await params;
    const actor = await resolveDiscoverActor(req);

    if (!actor.canPersist || !actor.persistentUserId) {
      return Response.json(
        { message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const existing = await db.query.discoverCustomSources.findFirst({
      where: eq(discoverCustomSources.id, id),
    });

    if (!existing) {
      return Response.json({ message: 'Source not found.' }, { status: 404 });
    }

    if (existing.userId !== actor.persistentUserId) {
      return Response.json({ message: 'Forbidden.' }, { status: 403 });
    }

    await db
      .delete(discoverCustomSources)
      .where(eq(discoverCustomSources.id, id));

    invalidateDiscoverCacheForUser(actor.persistentUserId);

    return Response.json({ deletedId: id }, { status: 200 });
  } catch (err: any) {
    console.error('Error deleting custom source:', err?.message || err);
    return Response.json(
      { message: 'Failed to delete custom source.' },
      { status: 500 },
    );
  }
};
