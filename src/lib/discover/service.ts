import { eq, desc } from 'drizzle-orm';
import db, { ensureDiscoverTables } from '@/lib/db';
import { discoverCustomSources, discoverPreferences } from '@/lib/db/schema';
import { searchSearxng, SearxngSearchResult } from '@/lib/searxng';
import {
  buildGoogleNewsSearchRssUrl,
  buildGoogleNewsTopicRssUrl,
  extractDomainFromUrl,
  getBuiltinSourcesForCountry,
  getCountryMeta,
  isValidCountryCode,
  isValidTopic,
} from './catalog';
import {
  buildArticleId,
  buildFaviconUrl,
  isSafeHttpUrl,
  parseFeedXml,
  safeFetchFeedXml,
  stripHtmlAndNormalize,
} from './rssFetcher';
import {
  DiscoverArticle,
  DiscoverCategoryTopic,
  DiscoverCountryCode,
  DiscoverPreferencesDTO,
  DiscoverSource,
  DiscoverSourceHealth,
  DiscoverTopic,
} from './types';

interface CacheEntry {
  blogs: DiscoverArticle[];
  sourcesHealth: DiscoverSourceHealth[];
  fetchedAt: string;
  timestamp: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const discoverCache = new Map<string, CacheEntry>();

const setBoundedCache = (key: string, entry: CacheEntry) => {
  if (discoverCache.has(key)) {
    discoverCache.delete(key);
  }
  while (discoverCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = discoverCache.keys().next().value;
    if (oldestKey) {
      discoverCache.delete(oldestKey);
    } else {
      break;
    }
  }
  discoverCache.set(key, entry);
};

export const invalidateDiscoverCacheForUser = (userId: string | null) => {
  const prefix = `${userId || 'anon'}:`;
  for (const key of discoverCache.keys()) {
    if (key.startsWith(prefix)) {
      discoverCache.delete(key);
    }
  }
};

export const normalizeUrlForDedup = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    const trackingParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
      'yclid',
      'mc_cid',
      'mc_eid',
      'ref',
    ];
    for (const param of trackingParams) {
      parsed.searchParams.delete(param);
    }
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const pathname = parsed.pathname.replace(/\/+$/, '') || '';
    const search = parsed.searchParams.toString();
    return `${parsed.protocol}//${host}${pathname}${search ? `?${search}` : ''}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
};

const tokenizeUnicodeWords = (text: string): Set<string> => {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  return new Set(tokens);
};

export const computeUnicodeTitleSimilarity = (a: string, b: string): number => {
  const setA = tokenizeUnicodeWords(a);
  const setB = tokenizeUnicodeWords(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
};

export const deduplicateAndDiversify = (
  articles: DiscoverArticle[],
  maxItems = 48,
): DiscoverArticle[] => {
  const seenUrls = new Set<string>();
  const uniqueArticles: DiscoverArticle[] = [];

  for (const article of articles) {
    if (!article.title || !isSafeHttpUrl(article.url)) continue;
    const normUrl = normalizeUrlForDedup(article.url);
    if (seenUrls.has(normUrl)) continue;

    const isNearDuplicateTitle = uniqueArticles.some(
      (existing) =>
        computeUnicodeTitleSimilarity(existing.title, article.title) >= 0.72,
    );
    if (isNearDuplicateTitle) continue;

    seenUrls.add(normUrl);
    uniqueArticles.push(article);
  }

  uniqueArticles.sort((a, b) => {
    const timeA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const timeB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return timeB - timeA;
  });

  // Soft source diversification across the feed so a single noisy feed does not dominate
  const buckets = new Map<string, DiscoverArticle[]>();
  for (const item of uniqueArticles) {
    const key = item.sourceId || item.sourceDomain || 'unknown';
    const list = buckets.get(key) || [];
    list.push(item);
    buckets.set(key, list);
  }

  const diversified: DiscoverArticle[] = [];
  const bucketQueues = Array.from(buckets.values());
  let round = 0;

  while (diversified.length < maxItems && bucketQueues.length > 0) {
    let addedInRound = false;
    for (const queue of bucketQueues) {
      if (queue.length > 0) {
        const next = queue.shift();
        if (next) {
          diversified.push(next);
          addedInRound = true;
          if (diversified.length >= maxItems) break;
        }
      }
    }
    if (!addedInRound) break;
    round++;
    if (round > maxItems) break;
  }

  return diversified;
};

const runWithConcurrency = async <T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const current = nextIndex++;
        results[current] = await worker(items[current]);
      }
    },
  );

  await Promise.all(workers);
  return results;
};

const mapSearxngResults = (
  rawResults: SearxngSearchResult[],
  meta: {
    sourceId: string;
    sourceName?: string;
    topic: string;
    country: string;
  },
): DiscoverArticle[] => {
  const mapped: DiscoverArticle[] = [];
  for (const item of rawResults) {
    if (!item?.title || !item?.url || !isSafeHttpUrl(item.url)) continue;
    const domain = extractDomainFromUrl(item.url);
    const title = stripHtmlAndNormalize(item.title, 220);
    const content = stripHtmlAndNormalize(item.content || item.title, 320);
    const candidateThumb =
      item.thumbnail || item.thumbnail_src || item.img_src || '';
    const thumbnail = isSafeHttpUrl(candidateThumb) ? candidateThumb : '';
    const rawDate = item.publishedDate || item.pubdate || item.published_date;
    let publishedAt: string | null = null;
    if (rawDate) {
      const ms = Date.parse(rawDate);
      if (Number.isFinite(ms) && ms <= Date.now() + 24 * 60 * 60 * 1000) {
        publishedAt = new Date(ms).toISOString();
      }
    }

    mapped.push({
      id: buildArticleId(item.url),
      title,
      content: content || domain,
      url: item.url,
      thumbnail,
      sourceId: meta.sourceId,
      sourceName: meta.sourceName || domain,
      sourceDomain: domain,
      sourceFavicon: buildFaviconUrl(domain),
      publishedAt,
      topic: meta.topic,
      country: meta.country,
    });
  }
  return mapped;
};

export const getUserDiscoverPreferences = async (
  userId: string | null,
): Promise<DiscoverPreferencesDTO> => {
  ensureDiscoverTables();
  if (!userId) {
    return {
      country: 'GLOBAL',
      defaultTopic: 'all',
      disabledSourceIds: [],
    };
  }

  const row = await db.query.discoverPreferences.findFirst({
    where: eq(discoverPreferences.userId, userId),
  });

  if (!row) {
    return {
      country: 'GLOBAL',
      defaultTopic: 'all',
      disabledSourceIds: [],
    };
  }

  return {
    country: isValidCountryCode(row.country) ? row.country : 'GLOBAL',
    defaultTopic: isValidTopic(row.defaultTopic) ? row.defaultTopic : 'all',
    disabledSourceIds: Array.isArray(row.disabledSourceIds)
      ? row.disabledSourceIds
      : [],
  };
};

export const getMergedSourcesForUser = async (
  userId: string | null,
  country: DiscoverCountryCode,
): Promise<{
  builtinSources: DiscoverSource[];
  customSources: DiscoverSource[];
}> => {
  ensureDiscoverTables();
  const prefs = await getUserDiscoverPreferences(userId);
  const disabledSet = new Set(prefs.disabledSourceIds);

  const builtinSources = getBuiltinSourcesForCountry(country).map((s) => ({
    ...s,
    enabled: !disabledSet.has(s.id),
  }));

  if (!userId) {
    return { builtinSources, customSources: [] };
  }

  const customRows = await db.query.discoverCustomSources.findMany({
    where: eq(discoverCustomSources.userId, userId),
    orderBy: [desc(discoverCustomSources.createdAt)],
  });

  const customSources: DiscoverSource[] = customRows
    .filter((row) => row.country === country || row.country === 'GLOBAL')
    .map((row) => ({
      id: row.id,
      name: row.name,
      url: row.url,
      domain: extractDomainFromUrl(row.url),
      sourceType: row.sourceType === 'domain' ? 'domain' : 'rss',
      country: isValidCountryCode(row.country) ? row.country : 'GLOBAL',
      topic: (isValidTopic(row.topic) && row.topic !== 'all'
        ? row.topic
        : 'tech') as DiscoverCategoryTopic,
      isCustom: true,
      enabled: Boolean(row.enabled),
    }));

  return { builtinSources, customSources };
};

export const fetchCountryDiscoverFeed = async (params: {
  country: DiscoverCountryCode;
  topic: DiscoverTopic;
  userId: string | null;
  refresh?: boolean;
  mode?: 'normal' | 'preview';
}): Promise<{
  blogs: DiscoverArticle[];
  sourcesHealth: DiscoverSourceHealth[];
  fetchedAt: string;
  country: DiscoverCountryCode;
  topic: DiscoverTopic;
  cached: boolean;
}> => {
  const mode = params.mode || 'normal';
  const cacheKey = `${params.userId || 'anon'}:${mode}:${params.country}:${params.topic}`;
  const now = Date.now();

  if (!params.refresh) {
    const cached = discoverCache.get(cacheKey);
    if (
      cached &&
      now - cached.timestamp < CACHE_TTL_MS &&
      cached.blogs.length > 0
    ) {
      return {
        blogs: cached.blogs,
        sourcesHealth: cached.sourcesHealth,
        fetchedAt: cached.fetchedAt,
        country: params.country,
        topic: params.topic,
        cached: true,
      };
    }
  }

  const { builtinSources, customSources } = await getMergedSourcesForUser(
    params.userId,
    params.country,
  );

  const allCountrySources = [...customSources, ...builtinSources];
  const topicFilteredSources =
    params.topic === 'all'
      ? allCountrySources
      : allCountrySources.filter((s) => s.topic === params.topic);

  const enabledSources = topicFilteredSources.filter((s) => s.enabled);

  // In preview mode, cap to 2 feeds for minimal latency
  const sourcesToFetch =
    mode === 'preview' ? enabledSources.slice(0, 2) : enabledSources;

  const sourcesHealth: DiscoverSourceHealth[] = [];
  const collectedArticles: DiscoverArticle[] = [];

  const rssSources = sourcesToFetch.filter((s) => s.sourceType === 'rss');
  const domainSources = sourcesToFetch.filter((s) => s.sourceType === 'domain');

  const rssResults = await runWithConcurrency(rssSources, 8, async (source) => {
    try {
      const xml = await safeFetchFeedXml(source.url, 6000);
      const items = parseFeedXml(xml, {
        sourceId: source.id,
        sourceName: source.name,
        sourceDomain: source.domain,
        topic: source.topic,
        country: params.country,
        limit: mode === 'preview' ? 8 : 16,
      });

      return {
        health: {
          sourceId: source.id,
          sourceName: source.name,
          status: items.length > 0 ? ('ok' as const) : ('empty' as const),
          itemCount: items.length,
        },
        items,
      };
    } catch {
      return {
        health: {
          sourceId: source.id,
          sourceName: source.name,
          status: 'error' as const,
          itemCount: 0,
        },
        items: [] as DiscoverArticle[],
      };
    }
  });

  for (const res of rssResults) {
    sourcesHealth.push(res.health);
    collectedArticles.push(...res.items);
  }

  if (domainSources.length > 0) {
    const domainResults = await runWithConcurrency(
      domainSources,
      4,
      async (source) => {
        const items: DiscoverArticle[] = [];
        try {
          const gNewsUrl = buildGoogleNewsSearchRssUrl(
            `site:${source.domain}`,
            params.country,
          );
          const xml = await safeFetchFeedXml(gNewsUrl, 6000);
          items.push(
            ...parseFeedXml(xml, {
              sourceId: source.id,
              sourceName: source.name,
              sourceDomain: source.domain,
              topic: source.topic,
              country: params.country,
              limit: 12,
            }),
          );
        } catch {
          // Ignore Google News fallback error per domain source
        }

        if (items.length < 4) {
          try {
            const countryMeta = getCountryMeta(params.country);
            const searxRes = await searchSearxng(`site:${source.domain}`, {
              pageno: 1,
              language: countryMeta.searxngLang,
            });
            items.push(
              ...mapSearxngResults(searxRes.results || [], {
                sourceId: source.id,
                sourceName: source.name,
                topic: source.topic,
                country: params.country,
              }),
            );
          } catch {
            // Ignore SearXNG fallback error per domain source
          }
        }

        return {
          health: {
            sourceId: source.id,
            sourceName: source.name,
            status: items.length > 0 ? ('ok' as const) : ('empty' as const),
            itemCount: items.length,
          },
          items,
        };
      },
    );

    for (const res of domainResults) {
      sourcesHealth.push(res.health);
      collectedArticles.push(...res.items);
    }
  }

  // Only supplement with Google News / SearXNG if the user actually has at least one enabled source
  // or if there were no built-in sources for this specific country+topic slice
  const hasUserDisabledAll =
    topicFilteredSources.length > 0 && enabledSources.length === 0;

  if (
    !hasUserDisabledAll &&
    collectedArticles.length < (mode === 'preview' ? 4 : 8)
  ) {
    try {
      const gNewsTopicUrl = buildGoogleNewsTopicRssUrl(
        params.topic,
        params.country,
      );
      const xml = await safeFetchFeedXml(gNewsTopicUrl, 6000);
      const gNewsItems = parseFeedXml(xml, {
        sourceId: `gnews-${params.country}-${params.topic}`,
        sourceName: 'Google News',
        sourceDomain: 'news.google.com',
        topic: params.topic === 'all' ? 'world' : params.topic,
        country: params.country,
        limit: mode === 'preview' ? 8 : 20,
      });
      collectedArticles.push(...gNewsItems);
    } catch {
      // Google News supplement failed silently
    }
  }

  if (
    !hasUserDisabledAll &&
    mode === 'normal' &&
    collectedArticles.length < 6
  ) {
    try {
      const countryMeta = getCountryMeta(params.country);
      const topicQueryMap: Record<DiscoverTopic, string> = {
        all: 'latest news',
        world: 'world news',
        tech: 'technology AI news',
        finance: 'finance economy news',
        science: 'science research news',
        culture: 'art culture news',
        sports: 'sports news',
        entertainment: 'entertainment cinema music news',
      };
      const searxRes = await searchSearxng(topicQueryMap[params.topic], {
        pageno: 1,
        language: countryMeta.searxngLang,
      });
      collectedArticles.push(
        ...mapSearxngResults(searxRes.results || [], {
          sourceId: `searx-${params.country}-${params.topic}`,
          topic: params.topic === 'all' ? 'world' : params.topic,
          country: params.country,
        }),
      );
    } catch {
      // SearXNG supplement failed silently
    }
  }

  const finalArticles = deduplicateAndDiversify(
    collectedArticles,
    mode === 'preview' ? 12 : 48,
  );
  const fetchedAt = new Date().toISOString();

  if (finalArticles.length > 0) {
    setBoundedCache(cacheKey, {
      blogs: finalArticles,
      sourcesHealth,
      fetchedAt,
      timestamp: now,
    });
  }

  return {
    blogs: finalArticles,
    sourcesHealth,
    fetchedAt,
    country: params.country,
    topic: params.topic,
    cached: false,
  };
};

const isLikelyHomepageUrl = (rawUrl: string): boolean => {
  try {
    const u = new URL(rawUrl);
    return (u.pathname === '/' || u.pathname === '') && !u.search;
  } catch {
    return false;
  }
};

export const executeCustomSearch = async (params: {
  queries: string[];
  country: DiscoverCountryCode;
  searchId: string;
  label: string;
}): Promise<DiscoverArticle[]> => {
  const countryMeta = getCountryMeta(params.country);
  const queries = params.queries.slice(0, 3);
  const collected: DiscoverArticle[] = [];

  await Promise.allSettled(
    queries.map(async (query) => {
      const [gNewsSettled, searxSettled] = await Promise.allSettled([
        (async () => {
          const rssUrl = buildGoogleNewsSearchRssUrl(query, params.country);
          const xml = await safeFetchFeedXml(rssUrl, 6000);
          return parseFeedXml(xml, {
            sourceId: `custom-search-gnews-${params.searchId}`,
            sourceName: 'Google News',
            sourceDomain: 'news.google.com',
            topic: 'custom',
            country: params.country,
            limit: 12,
          });
        })(),
        (async () => {
          const res = await searchSearxng(query, {
            pageno: 1,
            language: countryMeta.searxngLang,
          });
          return mapSearxngResults(res.results || [], {
            sourceId: `custom-search-searx-${params.searchId}`,
            topic: 'custom',
            country: params.country,
          });
        })(),
      ]);

      if (gNewsSettled.status === 'fulfilled') {
        collected.push(...gNewsSettled.value);
      }
      if (searxSettled.status === 'fulfilled') {
        collected.push(...searxSettled.value);
      }
    }),
  );

  // Prefer actual articles over bare root homepages when enough articles exist
  const nonHomepages = collected.filter(
    (item) => !isLikelyHomepageUrl(item.url),
  );
  const candidatePool = nonHomepages.length >= 4 ? nonHomepages : collected;

  return deduplicateAndDiversify(candidatePool, 18).map((article) => ({
    ...article,
    matchedSearchId: params.searchId,
    matchedSearchLabel: params.label,
  }));
};
