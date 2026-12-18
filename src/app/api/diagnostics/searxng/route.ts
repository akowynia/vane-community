import { NextRequest, NextResponse } from 'next/server';
import {
  fetchSearxngEndpoint,
  resolveEffectiveSearxngBaseUrl,
  SearxngSsrfError,
} from '@/lib/searxng';
import configManager from '@/lib/config';
import { requireAdmin } from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const POST = async (req: NextRequest) => {
  if (configManager.isSetupComplete()) {
    const adminCheck = await requireAdmin(req);
    if (adminCheck instanceof NextResponse) {
      return adminCheck;
    }
  }

  let requestedUrl = '';
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.url === 'string' && body.url.trim()) {
      requestedUrl = body.url.trim();
    }
  } catch {
    requestedUrl = '';
  }

  const targetUrl = resolveEffectiveSearxngBaseUrl(requestedUrl);
  const searchParams = new URLSearchParams({
    format: 'json',
    q: 'test',
  });

  const startTime = Date.now();

  try {
    const { res, resolvedBaseUrl, latencyMs } = await fetchSearxngEndpoint(
      targetUrl,
      searchParams,
      7000,
    );

    if (!res.ok) {
      return NextResponse.json({
        success: false,
        latencyMs,
        error: `HTTP Error ${res.status}: ${res.statusText || 'SearXNG returned non-200 status'}`,
        url: resolvedBaseUrl,
      });
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return NextResponse.json({
        success: false,
        latencyMs,
        error: 'SearXNG responded, but the output was not valid JSON.',
        url: resolvedBaseUrl,
      });
    }

    if (!data || typeof data !== 'object') {
      return NextResponse.json({
        success: false,
        latencyMs,
        error: 'SearXNG returned unexpected data format.',
        url: resolvedBaseUrl,
      });
    }

    const resultsCount = Array.isArray(data.results) ? data.results.length : 0;
    const unresponsiveCount = Array.isArray(data.unresponsive_engines)
      ? data.unresponsive_engines.length
      : 0;

    return NextResponse.json({
      success: true,
      latencyMs,
      resultsCount,
      unresponsiveCount,
      url: resolvedBaseUrl,
    });
  } catch (err: any) {
    if (err instanceof SearxngSsrfError) {
      return NextResponse.json(
        {
          success: false,
          error: `SSRF Validation: ${err.message.replace(/^SSRF Protection:\s*/i, '')}`,
          url: targetUrl,
        },
        { status: 400 },
      );
    }

    const latencyMs = Date.now() - startTime;
    const errorMessage =
      err?.name === 'AbortError'
        ? 'Connection timed out after 7000ms.'
        : err?.message ||
          'Unknown network error occurred while connecting to SearXNG.';

    return NextResponse.json({
      success: false,
      latencyMs,
      error: errorMessage,
      url: targetUrl,
    });
  }
};
