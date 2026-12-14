export const dynamic = 'force-dynamic';

import { eq, desc } from 'drizzle-orm';
import crypto from 'crypto';
import { z } from 'zod';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverCustomSources } from '@/lib/db/schema';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import configManager from '@/lib/config';
import {
  extractDomainFromUrl,
  isValidCountryCode,
  isValidTopic,
} from '@/lib/discover/catalog';
import { checkDiscoverRateLimit } from '@/lib/discover/rateLimit';
import { invalidateDiscoverCacheForUser } from '@/lib/discover/service';
import { validateUrlForSSRF } from '@/lib/security/ssrf';

const MAX_CUSTOM_SOURCES_PER_USER = 20;

const createSourceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().trim().min(3).max(500),
  sourceType: z.enum(['rss', 'domain']).default('rss'),
  country: z.string().default('GLOBAL'),
  topic: z.string().default('tech'),
});

export const GET = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !actor.user) {
      return Response.json(
        { sources: [], canPersist: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }
    if (!actor.persistentUserId) {
      return Response.json({ sources: [], canPersist: false }, { status: 200 });
    }

    const params = new URL(req.url).searchParams;
    const countryFilter = (params.get('country') || '').toUpperCase();

    const rows = await db.query.discoverCustomSources.findMany({
      where: eq(discoverCustomSources.userId, actor.persistentUserId),
      orderBy: [desc(discoverCustomSources.createdAt)],
    });

    const filtered = countryFilter
      ? rows.filter(
          (r) => r.country === countryFilter || r.country === 'GLOBAL',
        )
      : rows;

    return Response.json(
      {
        sources: filtered.map((r) => ({
          ...r,
          domain: extractDomainFromUrl(r.url),
          isCustom: true,
        })),
        canPersist: actor.canPersist,
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error listing custom sources:', err?.message || err);
    return Response.json(
      { message: 'Failed to load custom sources.', sources: [] },
      { status: 500 },
    );
  }
};

export const POST = async (req: Request) => {
  try {
    ensureDiscoverTables();
    const actor = await resolveDiscoverActor(req);

    if (!actor.canPersist || !actor.persistentUserId) {
      return Response.json(
        { message: 'Authentication required to add custom sources.' },
        { status: 401 },
      );
    }

    const rate = checkDiscoverRateLimit(
      actor.rateLimitKey,
      'discover_source_mutate',
    );
    if (!rate.allowed) {
      return Response.json(
        { message: 'Too many requests. Please try again shortly.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds || 10) },
        },
      );
    }

    const existingSources = await db.query.discoverCustomSources.findMany({
      where: eq(discoverCustomSources.userId, actor.persistentUserId),
      columns: { id: true },
    });

    if (existingSources.length >= MAX_CUSTOM_SOURCES_PER_USER) {
      return Response.json(
        {
          message: `Maximum limit of ${MAX_CUSTOM_SOURCES_PER_USER} custom sources reached.`,
        },
        { status: 400 },
      );
    }

    const body = await req.json();
    const parsed = createSourceSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: 'Invalid source details provided.' },
        { status: 400 },
      );
    }

    const upperCountry = parsed.data.country.toUpperCase();
    const country = isValidCountryCode(upperCountry) ? upperCountry : 'GLOBAL';

    const lowerTopic = parsed.data.topic.toLowerCase();
    const topic =
      isValidTopic(lowerTopic) && lowerTopic !== 'all' ? lowerTopic : 'tech';

    let normalizedUrl = parsed.data.url.trim();
    if (parsed.data.sourceType === 'domain') {
      const domainOnly = extractDomainFromUrl(
        normalizedUrl.includes('://')
          ? normalizedUrl
          : `https://${normalizedUrl}`,
      );
      if (!domainOnly || !domainOnly.includes('.')) {
        return Response.json(
          { message: 'Please enter a valid domain name (e.g. example.com).' },
          { status: 400 },
        );
      }
      normalizedUrl = `https://${domainOnly}`;
    } else if (!/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    const ssrfCheck = await validateUrlForSSRF(normalizedUrl);
    if (!ssrfCheck.valid) {
      return Response.json(
        {
          message:
            ssrfCheck.reason || 'Source URL is blocked by security policy.',
        },
        { status: 400 },
      );
    }

    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      userId: actor.persistentUserId,
      name: parsed.data.name,
      url: normalizedUrl,
      sourceType: parsed.data.sourceType,
      country,
      topic,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(discoverCustomSources).values(record);
    invalidateDiscoverCacheForUser(actor.persistentUserId);

    return Response.json(
      {
        source: {
          ...record,
          domain: extractDomainFromUrl(record.url),
          isCustom: true,
        },
      },
      { status: 201 },
    );
  } catch (err: any) {
    console.error('Error creating custom source:', err?.message || err);
    return Response.json(
      { message: 'Failed to create custom source.' },
      { status: 500 },
    );
  }
};
