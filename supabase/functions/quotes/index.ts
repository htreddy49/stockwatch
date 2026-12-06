// POST /functions/v1/quotes  (requires a logged-in user's JWT, checked by the Supabase gateway)
//   { "action": "quote",  "symbols": ["AAPL", "MSFT"] }  -> { quotes: { AAPL: Quote | null, ... } }
//   { "action": "search", "query": "apple" }             -> { results: SymbolMatch[] }

import { getQuotes, searchSymbols } from '../_shared/finnhub.ts';
import { corsHeaders, json } from '../_shared/http.ts';

const SYMBOL_RE = /^[A-Z0-9.\-]{1,15}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body: { action?: string; symbols?: unknown; query?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  try {
    if (body.action === 'quote') {
      if (!Array.isArray(body.symbols)) return json({ error: 'symbols must be an array' }, 400);
      const symbols = [...new Set(body.symbols.map((s) => String(s).trim().toUpperCase()))];
      if (symbols.length > 50) return json({ error: 'Too many symbols (max 50)' }, 400);
      if (!symbols.every((s) => SYMBOL_RE.test(s))) return json({ error: 'Invalid symbol' }, 400);
      return json({ quotes: await getQuotes(symbols) });
    }

    if (body.action === 'search') {
      const query = String(body.query ?? '').trim();
      if (query.length < 1 || query.length > 40) return json({ error: 'Query must be 1–40 characters' }, 400);
      return json({ results: await searchSymbols(query) });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'Stock data unavailable' }, 502);
  }
});
