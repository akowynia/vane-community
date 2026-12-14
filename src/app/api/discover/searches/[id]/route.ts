export const dynamic = 'force-dynamic';

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverCustomSearches } from '@/lib/db/schema';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import { isValidCountryCode } from '@/lib/discover/catalog';
import { planCustomSearchQueries } from '@/lib/discover/queryPlanner';
import { checkDiscoverRateLimit } from '@/lib/discover/rateLimit';
import { executeCustomSearch } from '@/lib/discover/service';
import { DiscoverCountryCode } from '@/lib/discover/types';

const updateSearchSchema = z.object({
  prompt: z.string().trim().min(2).max(500).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  country: z.string().optional(),
  chatModel: z
    .object({
      providerId: z.string().optional(),
      key: z.string().optional(),
    })
    .optional()
    .nullable(),
});

export const POST = async (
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

    const rate = checkDiscoverRateLimit(actor.rateLimitKey, 'discover_search');
    if (!rate.allowed) {
      return Response.json(
        { message: 'Too many refresh requests. Please wait a moment.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds || 10) },
        },
      );
    }

    const existing = await db.query.discoverCustomSearches.findFirst({
      where: eq(discoverCustomSearches.id, id),
    });

    if (!existing) {
      return Response.json({ message: 'Search not found.' }, { status: 404 });
    }

    if (existing.userId !== actor.persistentUserId) {
      return Response.json({ message: 'Forbidden.' }, { status: 403 });
    }

    const country: DiscoverCountryCode = isValidCountryCode(existing.country)
      ? existing.country
      : 'GLOBAL';

    const queries =
      Array.isArray(existing.queries) && existing.queries.length > 0
        ? existing.queries
        : [existing.prompt];

    const results = await executeCustomSearch({
      queries,
      country,
      searchId: existing.id,
      label: existing.label,
    });

    const now = new Date().toISOString();
    await db
      .update(discoverCustomSearches)
      .set({
        results,
        lastSearchedAt: now,
        updatedAt: now,
      })
      .where(eq(discoverCustomSearches.id, id));

    return Response.json(
      {
        search: {
          ...existing,
          results,
          lastSearchedAt: now,
          updatedAt: now,
        },
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error refreshing custom search:', err?.message || err);
    return Response.json(
      { message: 'Failed to refresh custom search.' },
      { status: 500 },
    );
  }
};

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

    const existing = await db.query.discoverCustomSearches.findFirst({
      where: eq(discoverCustomSearches.id, id),
    });

    if (!existing) {
      return Response.json({ message: 'Search not found.' }, { status: 404 });
    }

    if (existing.userId !== actor.persistentUserId) {
      return Response.json({ message: 'Forbidden.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = updateSearchSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid update payload.' },
        { status: 400 },
      );
    }

    const nextPrompt = parsed.data.prompt ?? existing.prompt;
    const upperCountry = (parsed.data.country || '').toUpperCase();
    const nextCountry: DiscoverCountryCode = isValidCountryCode(upperCountry)
      ? upperCountry
      : isValidCountryCode(existing.country)
        ? existing.country
        : 'GLOBAL';

    const promptOrCountryChanged =
      nextPrompt !== existing.prompt || nextCountry !== existing.country;

    let nextLabel = parsed.data.label ?? existing.label;
    let nextQueries = existing.queries || [nextPrompt];
    let nextResults = existing.results || [];
    let nextLastSearchedAt = existing.lastSearchedAt;

    if (promptOrCountryChanged) {
      const rate = checkDiscoverRateLimit(
        actor.rateLimitKey,
        'discover_search',
      );
      if (!rate.allowed) {
        return Response.json(
          { message: 'Too many search requests.' },
          { status: 429 },
        );
      }

      const plan = await planCustomSearchQueries({
        prompt: nextPrompt,
        country: nextCountry,
        user: actor.user,
        chatModel: parsed.data.chatModel,
      });

      nextLabel = parsed.data.label ?? plan.label;
      nextQueries = plan.queries;
      nextResults = await executeCustomSearch({
        queries: nextQueries,
        country: nextCountry,
        searchId: existing.id,
        label: nextLabel,
      });
      nextLastSearchedAt = new Date().toISOString();
    }

    const now = new Date().toISOString();
    await db
      .update(discoverCustomSearches)
      .set({
        prompt: nextPrompt,
        label: nextLabel,
        queries: nextQueries,
        country: nextCountry,
        results: nextResults,
        lastSearchedAt: nextLastSearchedAt,
        updatedAt: now,
      })
      .where(eq(discoverCustomSearches.id, id));

    return Response.json(
      {
        search: {
          ...existing,
          prompt: nextPrompt,
          label: nextLabel,
          queries: nextQueries,
          country: nextCountry,
          results: nextResults,
          lastSearchedAt: nextLastSearchedAt,
          updatedAt: now,
        },
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error updating custom search:', err?.message || err);
    return Response.json(
      { message: 'Failed to update custom search.' },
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

    const existing = await db.query.discoverCustomSearches.findFirst({
      where: eq(discoverCustomSearches.id, id),
    });

    if (!existing) {
      return Response.json({ message: 'Search not found.' }, { status: 404 });
    }

    if (existing.userId !== actor.persistentUserId) {
      return Response.json({ message: 'Forbidden.' }, { status: 403 });
    }

    await db
      .delete(discoverCustomSearches)
      .where(eq(discoverCustomSearches.id, id));

    return Response.json({ deletedId: id }, { status: 200 });
  } catch (err: any) {
    console.error('Error deleting custom search:', err?.message || err);
    return Response.json(
      { message: 'Failed to delete custom search.' },
      { status: 500 },
    );
  }
};
