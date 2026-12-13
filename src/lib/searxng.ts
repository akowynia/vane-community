import { getSearxngURL } from './config/serverRegistry';
import { validateSearxngURL } from './security/ssrf';

export class SearxngSsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearxngSsrfError';
  }
}

export interface SearxngSearchOptions {
  categories?: string[];
  engines?: string[];
  language?: string;
  pageno?: number;
}

export interface SearxngSearchResult {
  title: string;
  url: string;
  img_src?: string;
  thumbnail_src?: string;
  thumbnail?: string;
  content?: string;
  author?: string;
  iframe_src?: string;
  publishedDate?: string;
  pubdate?: string;
  published_date?: string;
}

export interface SearxngUnresponsiveEngine {
  engine: string;
  error: string;
  type: 'captcha' | 'rate_limit' | 'blocked' | 'error';
}

export interface SearxngResponse {
  results: SearxngSearchResult[];
  suggestions: string[];
  unresponsiveEngines: SearxngUnresponsiveEngine[];
}

export const classifyEngineError = (
  error: string,
): 'captcha' | 'rate_limit' | 'blocked' | 'error' => {
  const lower = error.toLowerCase();
  if (lower.includes('captcha')) {
    return 'captcha';
  }
  if (
    lower.includes('too many request') ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('ratelimit')
  ) {
    return 'rate_limit';
  }
  if (
    lower.includes('403') ||
    lower.includes('access denied') ||
    lower.includes('forbidden') ||
    lower.includes('blocked')
  ) {
    return 'blocked';
  }
  return 'error';
};

export const resolveEffectiveSearxngBaseUrl = (
  overrideUrl?: string,
): string => {
  let targetUrl =
    typeof overrideUrl === 'string' && overrideUrl.trim() !== ''
      ? overrideUrl.trim()
      : getSearxngURL();

  if (!targetUrl || targetUrl.trim() === '') {
    targetUrl =
      process.env.SEARXNG_API_URL ||
      process.env.SEARXNG_URL ||
      process.env.SEARX_URL ||
      'http://127.0.0.1:8080';
  }

  return targetUrl.trim().replace(/\/+$/, '');
};

export const buildSearxngCandidateUrls = (baseUrl: string): string[] => {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(normalized);
    if (parsed.hostname.toLowerCase() === 'localhost') {
      const candidates: string[] = [];
      for (const host of ['127.0.0.1', '[::1]']) {
        const clone = new URL(parsed.toString());
        clone.hostname = host;
        candidates.push(clone.toString().replace(/\/+$/, ''));
      }
      if (!candidates.includes(normalized)) {
        candidates.push(normalized);
      }
      return Array.from(new Set(candidates));
    }
  } catch {
    // Let validateSearxngURL report invalid URL formatting
  }
  return [normalized];
};

const isConnectionRetryableError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as {
    name?: string;
    code?: string;
    message?: string;
    cause?: { code?: string };
  };
  if (anyErr.name === 'AbortError') return false;
  const code = anyErr.code || anyErr.cause?.code || '';
  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH' ||
    code === 'EAI_AGAIN'
  ) {
    return true;
  }
  const msg = (anyErr.message || '').toLowerCase();
  return msg.includes('fetch failed') || msg.includes('econnrefused');
};

export const fetchSearxngEndpoint = async (
  baseUrl: string,
  searchParams: URLSearchParams,
  timeoutMs: number,
): Promise<{ res: Response; resolvedBaseUrl: string; latencyMs: number }> => {
  const primaryValidation = await validateSearxngURL(baseUrl);
  if (!primaryValidation.valid) {
    throw new SearxngSsrfError(
      `SSRF Protection: SearXNG URL is invalid or points to restricted destination: ${primaryValidation.reason}`,
    );
  }

  const candidates = buildSearxngCandidateUrls(baseUrl);
  const startTime = Date.now();
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const candidateValidation = await validateSearxngURL(candidate);
    if (!candidateValidation.valid) {
      throw new SearxngSsrfError(
        `SSRF Protection: SearXNG URL is invalid or points to restricted destination: ${candidateValidation.reason}`,
      );
    }

    const requestUrl = new URL(`${candidate}/search`);
    requestUrl.search = searchParams.toString();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(requestUrl, {
        headers: {
          'X-Forwarded-For': '127.0.0.1',
          'X-Real-IP': '127.0.0.1',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      return {
        res,
        resolvedBaseUrl: candidate,
        latencyMs: Date.now() - startTime,
      };
    } catch (err) {
      lastError = err;
      const hasNextCandidate = i < candidates.length - 1;
      if (hasNextCandidate && isConnectionRetryableError(err)) {
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error('SearXNG request failed.');
};

export const searchSearxng = async (
  query: string,
  opts?: SearxngSearchOptions,
): Promise<SearxngResponse> => {
  const searxngURL = resolveEffectiveSearxngBaseUrl();

  const searchParams = new URLSearchParams();
  searchParams.append('format', 'json');
  searchParams.append('q', query);

  if (opts) {
    Object.keys(opts).forEach((key) => {
      const value = opts[key as keyof SearxngSearchOptions];
      if (value === undefined || value === null) {
        return;
      }
      if (Array.isArray(value)) {
        if (value.length > 0) {
          searchParams.append(key, value.join(','));
        }
        return;
      }
      searchParams.append(key, String(value));
    });
  }

  const timeoutMs =
    parseInt(process.env.SEARXNG_TIMEOUT || '15000', 10) || 15000;
  const startTime = Date.now();

  console.log(
    `[SearXNG] Sending search request to: ${searxngURL}/search for query: "${query}"`,
  );

  try {
    const { res, resolvedBaseUrl, latencyMs } = await fetchSearxngEndpoint(
      searxngURL,
      searchParams,
      timeoutMs,
    );

    if (!res.ok) {
      console.error(
        `[SearXNG] HTTP error ${res.status} (${res.statusText}) from ${resolvedBaseUrl} for query "${query}" in ${latencyMs}ms`,
      );
      throw new Error(`SearXNG error: HTTP ${res.status}`);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      console.error(
        `[SearXNG] Received invalid JSON response from ${resolvedBaseUrl} for query "${query}" in ${latencyMs}ms`,
      );
      throw new Error('SearXNG returned an invalid response format.');
    }

    if (!data || typeof data !== 'object') {
      console.error(
        `[SearXNG] Unexpected data format from ${resolvedBaseUrl} for query "${query}" in ${latencyMs}ms`,
      );
      throw new Error('SearXNG returned unexpected data format.');
    }

    const results: SearxngSearchResult[] = Array.isArray(data.results)
      ? data.results
      : [];
    const suggestions: string[] = Array.isArray(data.suggestions)
      ? data.suggestions
      : [];

    const unresponsiveEngines: SearxngUnresponsiveEngine[] = [];

    if (Array.isArray(data.unresponsive_engines)) {
      for (const item of data.unresponsive_engines) {
        if (Array.isArray(item) && item.length >= 2) {
          const engine = String(item[0]);
          const errorMsg = String(item[1]);
          unresponsiveEngines.push({
            engine,
            error: errorMsg,
            type: classifyEngineError(errorMsg),
          });
        } else if (item && typeof item === 'object') {
          const engine = String(item.engine || item.name || 'unknown');
          const errorMsg = String(item.error || item.message || '');
          unresponsiveEngines.push({
            engine,
            error: errorMsg,
            type: classifyEngineError(errorMsg),
          });
        }
      }
    }

    console.log(
      `[SearXNG] Completed search for "${query}" in ${latencyMs}ms. Results: ${results.length}, Unresponsive engines: ${unresponsiveEngines.length}`,
    );

    if (unresponsiveEngines.length > 0) {
      console.warn(
        `[SearXNG] Unresponsive engines for "${query}": ${unresponsiveEngines
          .map((e) => `${e.engine} (${e.type}): ${e.error}`)
          .join('; ')}`,
      );
    }

    return { results, suggestions, unresponsiveEngines };
  } catch (err: any) {
    const elapsed = Date.now() - startTime;
    if (err?.name === 'AbortError') {
      console.error(
        `[SearXNG] Search timed out after ${timeoutMs}ms for query "${query}" (URL: ${searxngURL})`,
      );
      throw new Error(`SearXNG search timed out after ${timeoutMs}ms`);
    }
    if (
      err instanceof SearxngSsrfError ||
      err?.message?.startsWith('SSRF Protection:')
    ) {
      console.error(`[SearXNG] SSRF Protection triggered: ${err.message}`);
      throw err;
    }
    console.error(
      `[SearXNG] Search failed after ${elapsed}ms for query "${query}" (URL: ${searxngURL}):`,
      err?.message || err,
    );
    throw new Error(err?.message || 'SearXNG search failed.');
  }
};
