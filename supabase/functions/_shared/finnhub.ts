// Finnhub client used by the Edge Functions. The API key never leaves the server.

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  previousClose: number;
  high: number;
  low: number;
  open: number;
  time: number; // unix seconds of the last trade
}

export interface SymbolMatch {
  symbol: string;
  name: string;
  type: string;
}

const BASE = 'https://finnhub.io/api/v1';

function apiKey(): string {
  const key = Deno.env.get('FINNHUB_API_KEY');
  if (!key) throw new Error('FINNHUB_API_KEY is not set');
  return key;
}

// Small per-instance cache so many users watching the same stock share one API call.
const cache = new Map<string, { at: number; quote: Quote | null }>();
const CACHE_MS = 15_000;

export async function getQuote(symbol: string): Promise<Quote | null> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.quote;

  const res = await fetch(`${BASE}/quote?symbol=${encodeURIComponent(symbol)}`, {
    headers: { 'X-Finnhub-Token': apiKey() },
  });
  if (res.status === 429) throw new Error('Stock data rate limit reached, try again shortly');
  if (!res.ok) throw new Error(`Quote request failed (${res.status})`);

  const q = await res.json();
  // Finnhub answers unknown symbols with all zeros.
  const quote: Quote | null =
    !q || (!q.c && !q.pc)
      ? null
      : {
          symbol,
          price: q.c,
          change: q.d ?? q.c - q.pc,
          changePercent: q.dp ?? (q.pc ? ((q.c - q.pc) / q.pc) * 100 : 0),
          previousClose: q.pc,
          high: q.h,
          low: q.l,
          open: q.o,
          time: q.t,
        };
  cache.set(symbol, { at: Date.now(), quote });
  return quote;
}

/** Fetch several quotes with limited concurrency. Failed/unknown symbols map to null. */
export async function getQuotes(symbols: string[], concurrency = 8): Promise<Record<string, Quote | null>> {
  const out: Record<string, Quote | null> = {};
  let i = 0;
  let firstError: unknown = null;
  async function worker() {
    while (i < symbols.length) {
      const s = symbols[i++];
      try {
        out[s] = await getQuote(s);
      } catch (e) {
        firstError ??= e;
        out[s] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, symbols.length) }, worker));
  // If every request failed it's a real outage/config problem: surface it.
  if (symbols.length > 0 && firstError && symbols.every((s) => out[s] === null)) throw firstError;
  return out;
}

export async function searchSymbols(query: string): Promise<SymbolMatch[]> {
  const res = await fetch(`${BASE}/search?q=${encodeURIComponent(query)}&exchange=US`, {
    headers: { 'X-Finnhub-Token': apiKey() },
  });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const body = await res.json();
  const results: Array<{ symbol: string; description: string; type: string }> = body?.result ?? [];
  return results
    .filter((r) => /^[A-Z0-9.\-]{1,15}$/.test(r.symbol))
    .slice(0, 15)
    .map((r) => ({ symbol: r.symbol, name: r.description, type: r.type }));
}
