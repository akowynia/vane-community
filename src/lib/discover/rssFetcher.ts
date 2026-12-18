import crypto from 'crypto';
import { validateUrlForSSRF } from '@/lib/security/ssrf';
import { extractDomainFromUrl } from './catalog';
import { DiscoverArticle } from './types';

const MAX_FEED_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

export const isSafeHttpUrl = (rawUrl: string): boolean => {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

export const safeFetchFeedXml = async (
  rawUrl: string,
  timeoutMs = 6000,
): Promise<string> => {
  let currentUrl = rawUrl.trim();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ssrfResult = await validateUrlForSSRF(currentUrl);
    if (!ssrfResult.valid) {
      throw new Error(`SSRF blocked: ${ssrfResult.reason || 'invalid target'}`);
    }

    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent':
          'VaneDiscoverBot/1.0 (+https://github.com/akowynia/vane-community)',
        Accept:
          'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error(
          `Too many or invalid redirects from feed (${res.status})`,
        );
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = nextUrl;
      continue;
    }

    if (!res.ok) {
      throw new Error(`Feed HTTP error: ${res.status}`);
    }

    const contentLength = Number(res.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_FEED_BYTES) {
      throw new Error('Feed exceeds maximum allowed payload size');
    }

    if (!res.body) {
      const text = await res.text();
      if (text.length > MAX_FEED_BYTES) {
        throw new Error('Feed exceeds maximum allowed payload size');
      }
      if (/<!ENTITY/i.test(text)) {
        throw new Error('Rejected XML payload containing entity declarations');
      }
      return text;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_FEED_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error('Feed exceeds maximum allowed payload size');
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const xml = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    if (/<!ENTITY/i.test(xml)) {
      throw new Error('Rejected XML payload containing entity declarations');
    }

    return xml;
  }

  throw new Error('Failed to fetch feed after redirects');
};

const decodeXmlEntities = (input: string): string => {
  if (!input) return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = parseInt(dec, 10);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
      const code = parseInt(hex, 16);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    });
};

export const stripHtmlAndNormalize = (
  raw: string,
  maxLength: number,
): string => {
  if (!raw) return '';
  const decoded = decodeXmlEntities(raw);
  const withoutTags = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const secondPassDecoded = decodeXmlEntities(withoutTags)
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();

  if (secondPassDecoded.length <= maxLength) {
    return secondPassDecoded;
  }
  return `${secondPassDecoded.slice(0, maxLength - 1).trimEnd()}…`;
};

const extractTagContent = (block: string, tagNames: string[]): string => {
  for (const tag of tagNames) {
    const escaped = tag.replace(/:/g, '\\:');
    const regex = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      'i',
    );
    const match = block.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return '';
};

const extractAtomLink = (block: string): string => {
  const linkTags = block.match(/<link\b[^>]*>/gi) || [];
  let fallbackHref = '';

  for (const tag of linkTags) {
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    const href = hrefMatch ? decodeXmlEntities(hrefMatch[1]).trim() : '';
    if (!href) continue;

    if (!relMatch || relMatch[1].toLowerCase() === 'alternate') {
      return href;
    }
    if (!fallbackHref) {
      fallbackHref = href;
    }
  }

  return fallbackHref;
};

const extractThumbnailUrl = (block: string, rawBody: string): string => {
  const mediaMatches = [
    block.match(/<media:content\b[^>]*\burl=["']([^"']+)["'][^>]*>/i),
    block.match(/<media:thumbnail\b[^>]*\burl=["']([^"']+)["'][^>]*>/i),
    block.match(
      /<enclosure\b[^>]*\btype=["']image\/[^"']+["'][^>]*\burl=["']([^"']+)["'][^>]*>/i,
    ),
    block.match(
      /<enclosure\b[^>]*\burl=["']([^"']+)["'][^>]*\btype=["']image\/[^"']+["'][^>]*>/i,
    ),
  ];

  for (const m of mediaMatches) {
    if (m && m[1]) {
      const candidate = decodeXmlEntities(m[1]).trim();
      if (isSafeHttpUrl(candidate)) return candidate;
    }
  }

  const decodedBody = decodeXmlEntities(rawBody);
  const imgMatch = decodedBody.match(
    /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i,
  );
  if (imgMatch && imgMatch[1]) {
    const candidate = decodeXmlEntities(imgMatch[1]).trim();
    if (isSafeHttpUrl(candidate)) return candidate;
  }

  return '';
};

const parseSafeDate = (rawDate: string): string | null => {
  if (!rawDate) return null;
  const cleaned = stripHtmlAndNormalize(rawDate, 80);
  if (!cleaned) return null;
  const ms = Date.parse(cleaned);
  if (!Number.isFinite(ms)) return null;
  // Ignore dates more than 24 hours in the future to guard against malformed feeds
  if (ms > Date.now() + 24 * 60 * 60 * 1000) return null;
  return new Date(ms).toISOString();
};

export const buildFaviconUrl = (domain: string): string => {
  const clean = domain.trim().toLowerCase();
  if (!clean) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=64`;
};

export const buildArticleId = (url: string): string =>
  crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);

export const parseFeedXml = (
  xml: string,
  meta: {
    sourceId: string;
    sourceName: string;
    sourceDomain: string;
    topic: string;
    country: string;
    limit?: number;
  },
): DiscoverArticle[] => {
  if (!xml || typeof xml !== 'string') return [];
  if (/<!ENTITY/i.test(xml)) return [];

  const isGoogleNewsFeed = meta.sourceDomain.includes('news.google.com');
  const limit = meta.limit ?? 20;

  const rssItems = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const atomEntries =
    rssItems.length === 0
      ? xml.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || []
      : [];

  const rawBlocks = rssItems.length > 0 ? rssItems : atomEntries;
  const articles: DiscoverArticle[] = [];

  for (const block of rawBlocks) {
    if (articles.length >= limit) break;

    const rawTitle = extractTagContent(block, ['title']);
    let title = stripHtmlAndNormalize(rawTitle, 220);

    let link = stripHtmlAndNormalize(extractTagContent(block, ['link']), 1000);
    if (!link) {
      link = extractAtomLink(block);
    }

    if (!title || !isSafeHttpUrl(link)) continue;

    const rawDesc =
      extractTagContent(block, [
        'content:encoded',
        'description',
        'summary',
        'content',
      ]) || '';

    let sourceName = meta.sourceName;
    let sourceDomain = meta.sourceDomain;

    if (isGoogleNewsFeed) {
      const sourceTagMatch = block.match(
        /<source\b([^>]*)>([\s\S]*?)<\/source>/i,
      );
      if (sourceTagMatch) {
        const extractedPublisher = stripHtmlAndNormalize(sourceTagMatch[2], 80);
        if (extractedPublisher) {
          sourceName = extractedPublisher;
          const suffix = ` - ${extractedPublisher}`;
          if (title.endsWith(suffix) && title.length > suffix.length + 10) {
            title = title.slice(0, -suffix.length).trim();
          }
        }
        const sourceUrlMatch = sourceTagMatch[1].match(
          /\burl=["']([^"']+)["']/i,
        );
        if (sourceUrlMatch && isSafeHttpUrl(sourceUrlMatch[1])) {
          sourceDomain = extractDomainFromUrl(sourceUrlMatch[1]);
        }
      }
    }

    let content = stripHtmlAndNormalize(rawDesc, 320);
    if (!content || content.toLowerCase() === title.toLowerCase()) {
      content = sourceName;
    }

    const thumbnail = extractThumbnailUrl(block, rawDesc);
    const publishedAt = parseSafeDate(
      extractTagContent(block, ['pubDate', 'published', 'updated', 'dc:date']),
    );

    articles.push({
      id: buildArticleId(link),
      title,
      content,
      url: link,
      thumbnail,
      sourceId: meta.sourceId,
      sourceName,
      sourceDomain,
      sourceFavicon: buildFaviconUrl(sourceDomain),
      publishedAt,
      topic: meta.topic,
      country: meta.country,
    });
  }

  return articles;
};
