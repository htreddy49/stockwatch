// Upstox client for Indian stocks (NSE/BSE). Personal use by the account holder only.
// Endpoints and field names follow Upstox's official SDK (upstox-js-sdk):
//   GET  /v3/market-quote/ltp?instrument_key=A,B   -> data: { "NSE_EQ:RELIANCE": { last_price, cp, instrument_token, ... } }
//   GET  /v2/instruments/search?query=...           -> data: [{ instrument_key, trading_symbol, name, exchange, segment, instrument_type }]
//   POST /v3/login/auth/token/request/{client_id}   -> asks you to approve today's token in the Upstox app
//   GET  /v2/user/profile                            -> used to check a delivered token is real

import type { Quote, SymbolMatch } from './finnhub.ts';

const BASE = 'https://api.upstox.com';

export class UpstoxAuthError extends Error {
  constructor(message = 'Upstox isn’t connected today. Approve the login request in the Upstox app (or tap “Request Upstox login” in Settings).') {
    super(message);
    this.name = 'UpstoxAuthError';
  }
}

// deno-lint-ignore no-explicit-any
type Db = any;

/** Today's token: from the database (delivered each morning), else the UPSTOX_ACCESS_TOKEN secret. */
export async function getUpstoxToken(db: Db): Promise<string | null> {
  const { data } = await db.from('upstox_token').select('access_token, expires_at').eq('id', 1).maybeSingle();
  if (data?.access_token && new Date(data.expires_at).getTime() > Date.now()) return data.access_token;
  return Deno.env.get('UPSTOX_ACCESS_TOKEN') || null;
}

/** Upstox tokens expire at the next 03:30 in India (UTC+05:30, no daylight saving) = 22:00 UTC. */
export function nextUpstoxExpiry(now: Date = new Date()): Date {
  const expiry = new Date(now);
  expiry.setUTCHours(22, 0, 0, 0);
  if (expiry.getTime() <= now.getTime()) expiry.setUTCDate(expiry.getUTCDate() + 1);
  return expiry;
}

async function call(path: string, token: string): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 401) throw new UpstoxAuthError();
  if (res.status === 429) throw new Error('Upstox rate limit reached, try again shortly');
  if (!res.ok) throw new Error(`Upstox request failed (${res.status})`);
  return res.json();
}

/**
 * Prices for Indian stocks, keyed by the instrument key you asked with.
 * (Upstox keys its answer by "NSE_EQ:SYMBOL"; each entry's instrument_token is the key we sent.)
 */
export async function getIndianQuotes(keys: string[], token: string): Promise<Record<string, Quote | null>> {
  const out: Record<string, Quote | null> = Object.fromEntries(keys.map((k) => [k, null]));
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const body = (await call(`/v3/market-quote/ltp?instrument_key=${chunk.map(encodeURIComponent).join(',')}`, token)) as {
      data?: Record<string, { last_price?: number; cp?: number; instrument_token?: string }>;
    };
    for (const entry of Object.values(body?.data ?? {})) {
      const key = entry.instrument_token;
      if (!key || !(key in out) || typeof entry.last_price !== 'number') continue;
      const price = entry.last_price;
      const prev = typeof entry.cp === 'number' && entry.cp > 0 ? entry.cp : price;
      out[key] = {
        symbol: key,
        price,
        change: price - prev,
        changePercent: prev ? ((price - prev) / prev) * 100 : 0,
        previousClose: prev,
        high: 0,
        low: 0,
        open: 0,
        time: Math.floor(Date.now() / 1000),
      };
    }
  }
  return out;
}

export interface IndianMatch extends SymbolMatch {
  exchange: 'NSE' | 'BSE';
  instrument_key: string;
}

/** Search NSE/BSE equities by name or ticker. */
export async function searchIndian(query: string, token: string): Promise<IndianMatch[]> {
  const params = new URLSearchParams({ query, exchanges: 'NSE,BSE', segments: 'EQ', records: '20' });
  const body = (await call(`/v2/instruments/search?${params}`, token)) as {
    data?: Array<{ instrument_key?: string; trading_symbol?: string; name?: string; exchange?: string; instrument_type?: string }>;
  };
  return (body?.data ?? [])
    .filter((r) => r.instrument_key && /^(NSE|BSE)_EQ\|[A-Z0-9]{1,24}$/.test(r.instrument_key) && r.trading_symbol)
    .filter((r) => /^[A-Z0-9.&\-]{1,20}$/.test(r.trading_symbol!.toUpperCase()))
    .map((r) => ({
      symbol: r.trading_symbol!.toUpperCase(),
      name: r.name ?? r.trading_symbol!,
      type: r.instrument_type ?? 'EQ',
      exchange: r.instrument_key!.startsWith('BSE') ? ('BSE' as const) : ('NSE' as const),
      instrument_key: r.instrument_key!,
    }))
    .slice(0, 15);
}

/** Ask Upstox to send you an approval request for today's token. */
export async function requestUpstoxToken(): Promise<{ authorization_expiry?: unknown }> {
  const clientId = Deno.env.get('UPSTOX_CLIENT_ID');
  const clientSecret = Deno.env.get('UPSTOX_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('UPSTOX_CLIENT_ID / UPSTOX_CLIENT_SECRET are not set');
  const res = await fetch(`${BASE}/v3/login/auth/token/request/${encodeURIComponent(clientId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_secret: clientSecret }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.errors?.[0]?.message ?? `Upstox token request failed (${res.status})`);
  return body?.data ?? {};
}

/** Returns the Upstox user id if the token is genuine and working. */
export async function verifyUpstoxToken(token: string): Promise<string | null> {
  try {
    const body = (await call('/v2/user/profile', token)) as { data?: { user_id?: string } };
    return body?.data?.user_id ?? null;
  } catch {
    return null;
  }
}
