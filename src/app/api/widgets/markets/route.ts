import { NextRequest } from 'next/server';
import YahooFinance from 'yahoo-finance2';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';

const yf = new YahooFinance({
  suppressNotices: ['yahooSurvey'],
});

const SYMBOL_REGEX = /^[A-Z0-9.=^/-]{1,15}$/;
const DEFAULT_SYMBOLS = ['BTC-USD', 'EURPLN=X', '^GSPC', 'NVDA'];

export interface MarketQuoteItem {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  marketState: string;
}

export const GET = async (req: NextRequest) => {
  try {
    const user = await resolveRequestUser(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !user) {
      return Response.json(
        { quotes: [], message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const url = new URL(req.url);
    const rawSymbols = url.searchParams.get('symbols') || '';

    const parsedSymbols = rawSymbols
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => SYMBOL_REGEX.test(s))
      .slice(0, 6);

    const symbols =
      parsedSymbols.length > 0
        ? Array.from(new Set(parsedSymbols))
        : DEFAULT_SYMBOLS;

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error('Market data request timed out')),
        6000,
      );
    });

    const quotesPromise = Promise.allSettled(
      symbols.map(async (symbol) => {
        const quote = (await yf.quote(symbol)) as
          | Record<string, any>
          | undefined;
        if (!quote || typeof quote.regularMarketPrice !== 'number') {
          return null;
        }
        return {
          symbol: String(quote.symbol || symbol),
          name: String(
            quote.shortName || quote.longName || quote.symbol || symbol,
          ).slice(0, 48),
          price: quote.regularMarketPrice,
          change:
            typeof quote.regularMarketChange === 'number'
              ? quote.regularMarketChange
              : 0,
          changePercent:
            typeof quote.regularMarketChangePercent === 'number'
              ? quote.regularMarketChangePercent
              : 0,
          currency: typeof quote.currency === 'string' ? quote.currency : 'USD',
          marketState:
            typeof quote.marketState === 'string'
              ? quote.marketState
              : 'REGULAR',
        } satisfies MarketQuoteItem;
      }),
    );

    const results = await Promise.race([quotesPromise, timeoutPromise]);
    const quotes: MarketQuoteItem[] = results
      .filter(
        (r): r is PromiseFulfilledResult<MarketQuoteItem | null> =>
          r.status === 'fulfilled' && r.value !== null,
      )
      .map((r) => r.value!);

    return Response.json({ quotes }, { status: 200 });
  } catch (err: any) {
    console.error('Error fetching market widget quotes:', err?.message || err);
    return Response.json(
      { quotes: [], message: 'Failed to load market quotes.' },
      { status: 500 },
    );
  }
};
