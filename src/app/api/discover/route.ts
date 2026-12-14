export const dynamic = 'force-dynamic';

import { isValidCountryCode, isValidTopic } from '@/lib/discover/catalog';
import { resolveDiscoverActor } from '@/lib/discover/auth';
import { checkDiscoverRateLimit } from '@/lib/discover/rateLimit';
import configManager from '@/lib/config';
import {
  fetchCountryDiscoverFeed,
  getUserDiscoverPreferences,
} from '@/lib/discover/service';
import { DiscoverCountryCode, DiscoverTopic } from '@/lib/discover/types';

export const GET = async (req: Request) => {
  try {
    const params = new URL(req.url).searchParams;
    const mode: 'normal' | 'preview' =
      params.get('mode') === 'preview' ? 'preview' : 'normal';
    const refresh = params.get('refresh') === 'true';

    const actor = await resolveDiscoverActor(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !actor.user) {
      return Response.json(
        {
          blogs: [],
          sourcesHealth: [],
          message: 'Authentication required.',
        },
        { status: 401 },
      );
    }

    if (refresh) {
      const rate = checkDiscoverRateLimit(
        actor.rateLimitKey,
        'discover_refresh',
      );
      if (!rate.allowed) {
        return Response.json(
          {
            blogs: [],
            message: 'Too many refresh requests. Please wait a moment.',
          },
          {
            status: 429,
            headers: {
              'Retry-After': String(rate.retryAfterSeconds || 10),
            },
          },
        );
      }
    }

    const prefs = await getUserDiscoverPreferences(actor.persistentUserId);

    const rawCountry = (params.get('country') || '').toUpperCase();
    const country: DiscoverCountryCode = isValidCountryCode(rawCountry)
      ? rawCountry
      : prefs.country;

    const rawTopic = (params.get('topic') || '').toLowerCase();
    const topic: DiscoverTopic = isValidTopic(rawTopic)
      ? rawTopic
      : mode === 'preview'
        ? 'all'
        : prefs.defaultTopic;

    const result = await fetchCountryDiscoverFeed({
      country,
      topic,
      userId: actor.persistentUserId,
      refresh,
      mode,
    });

    return Response.json(result, { status: 200 });
  } catch (err: any) {
    console.error('Error in discover GET route:', err?.message || err);
    return Response.json(
      {
        blogs: [],
        sourcesHealth: [],
        message: 'Failed to load discover feed.',
      },
      { status: 500 },
    );
  }
};
