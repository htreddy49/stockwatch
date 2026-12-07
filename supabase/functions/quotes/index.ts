// POST /functions/v1/quotes  (requires a logged-in user's JWT, checked by the Supabase gateway)
//   { "action": "quote",  "symbols": ["AAPL", "NSE_EQ|INE002A01018"] } -> { quotes: { AAPL: Quote | null, ... } }
//      US tickers come from Finnhub, Upstox instrument keys (contain "|") from Upstox.
//   { "action": "search", "query": "apple", "market": "US" | "IN" }  -> { results: [...] }

import { createClient } from 'npm:@supabase/supabase-js@2';
import { getQuotes, searchSymbols, type Quote } from '../_shared/finnhub.ts';
import { corsHeaders, json } from '../_shared/http.ts';
import { isIndianKey } from '../_shared/rules.ts';
import { getIndianQuotes, getUpstoxToken, searchIndian, UpstoxAuthError } from '../_shared/upstox.ts';

const US_SYMBOL_RE = /^[A-Z0-9.\-]{1,15}$/;

function serviceDb() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body: { action?: string; symbols?: unknown; query?: unknown; market?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  try {
    if (body.action === 'quote') {
      if (!Array.isArray(body.symbols)) return json({ error: 'symbols must be an array' }, 400);
      const keys = [...new Set(body.symbols.map((s) => String(s).trim().toUpperCase()))];
      if (keys.length > 60) return json({ error: 'Too many symbols (max 60)' }, 400);
      const indian = keys.filter(isIndianKey);
      const us = keys.filter((k) => !isIndianKey(k));
      if (!us.every((s) => US_SYMBOL_RE.test(s))) return json({ error: 'Invalid symbol' }, 400);

      const quotes: Record<string, Quote | null> = {};
      const errors: string[] = [];
      await Promise.all([
        us.length
          ? getQuotes(us).then((q) => Object.assign(quotes, q)).catch((e) => errors.push(e.message))
          : null,
        indian.length
          ? (async () => {
              const token = await getUpstoxToken(serviceDb());
              if (!token) throw new UpstoxAuthError();
              Object.assign(quotes, await getIndianQuotes(indian, token));
            })().catch((e) => errors.push(e.message))
          : null,
      ]);
      for (const k of keys) if (!(k in quotes)) quotes[k] = null;
      // Partial success is still useful: return what we have plus a warning.
      return json({ quotes, ...(errors.length ? { warning: errors.join(' ') } : {}) });
    }

    if (body.action === 'search') {
      const query = String(body.query ?? '').trim();
      if (query.length < 1 || query.length > 40) return json({ error: 'Query must be 1–40 characters' }, 400);
      if (body.market === 'IN') {
        const token = await getUpstoxToken(serviceDb());
        if (!token) throw new UpstoxAuthError();
        return json({ results: await searchIndian(query, token) });
      }
      const results = (await searchSymbols(query)).map((r) => ({ ...r, exchange: 'US', instrument_key: null }));
      return json({ results });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'Stock data unavailable' }, e instanceof UpstoxAuthError ? 503 : 502);
  }
});
