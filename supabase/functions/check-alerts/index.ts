// Called every minute by pg_cron (see migrations/*_alert_schedule.sql).
// Finds armed targets, checks live prices, marks hits and sends push notifications.
// US stocks are priced by Finnhub, Indian (NSE/BSE) stocks by Upstox; each market is only
// checked while it is open.
//
// Auth: header `x-cron-secret` must equal the CRON_SECRET function secret.
// Add `?force=1` to run outside market hours (handy for testing).

import { createClient } from 'npm:@supabase/supabase-js@2';
import { getQuotes, type Quote } from '../_shared/finnhub.ts';
import { json, safeEqual } from '../_shared/http.ts';
import { activeTarget, currencyOf, type Exchange, isMarketOpen, isTargetHit, type Position, quoteKey } from '../_shared/rules.ts';
import { getIndianQuotes, getUpstoxToken } from '../_shared/upstox.ts';

interface ItemRow extends Position {
  id: string;
  user_id: string;
  symbol: string;
  exchange: Exchange;
  instrument_key: string | null;
}

// Finnhub free tier allows ~60 calls/minute; leave headroom for the app's own refreshes.
const MAX_US_SYMBOLS_PER_RUN = 40;
// Upstox takes up to 500 keys in one call; one call per run is plenty.
const MAX_INDIAN_KEYS_PER_RUN = 500;

function rotate<T>(all: T[], max: number): T[] {
  if (all.length <= max) return all;
  const start = (Math.floor(Date.now() / 60_000) * max) % all.length;
  return [...all.slice(start), ...all.slice(0, start)].slice(0, max);
}

function money(value: number, exchange: Exchange): string {
  return currencyOf(exchange) === 'INR' ? `₹${value.toFixed(2)}` : `$${value.toFixed(2)}`;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  const given = req.headers.get('x-cron-secret') ?? '';
  if (!secret || !safeEqual(given, secret)) return json({ error: 'Unauthorized' }, 401);

  const force = new URL(req.url).searchParams.get('force') === '1';
  const usOpen = force || isMarketOpen('US');
  const inOpen = force || isMarketOpen('NSE');
  if (!usOpen && !inOpen) return json({ skipped: 'market closed' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  let query = db
    .from('watchlist_items')
    .select('id, user_id, symbol, exchange, instrument_key, status, buy_target, buy_price, quantity, sell_target')
    .eq('alert_enabled', true)
    .is('alert_triggered_at', null)
    .or('and(status.eq.watching,buy_target.not.is.null),and(status.eq.owned,sell_target.not.is.null)');
  if (!usOpen) query = query.neq('exchange', 'US');
  if (!inOpen) query = query.eq('exchange', 'US');
  const { data, error } = await query.order('updated_at', { ascending: true }).limit(2000);
  if (error) return json({ error: error.message }, 500);
  const items = (data ?? []) as ItemRow[];
  if (!items.length) return json({ checked: 0, hits: 0 });

  const usSymbols = rotate([...new Set(items.filter((i) => i.exchange === 'US').map((i) => i.symbol))].sort(), MAX_US_SYMBOLS_PER_RUN);
  const inKeys = rotate(
    [...new Set(items.filter((i) => i.exchange !== 'US' && i.instrument_key).map((i) => i.instrument_key!))].sort(),
    MAX_INDIAN_KEYS_PER_RUN,
  );

  const quotes: Record<string, Quote | null> = {};
  const errors: string[] = [];
  await Promise.all([
    usSymbols.length ? getQuotes(usSymbols, 5).then((q) => Object.assign(quotes, q)).catch((e) => errors.push(`US: ${e.message}`)) : null,
    inKeys.length
      ? (async () => {
          const token = await getUpstoxToken(db);
          if (!token) throw new Error('Upstox not connected');
          Object.assign(quotes, await getIndianQuotes(inKeys, token));
        })().catch((e) => errors.push(`India: ${e.message}`))
      : null,
  ]);
  if (errors.length && !Object.values(quotes).some(Boolean)) return json({ error: errors.join(' ') }, 502);

  const hits = items.filter((i) => {
    const q = quotes[quoteKey(i)];
    return q && isTargetHit(i, q.price);
  });

  const messages: Array<{ user_id: string; title: string; body: string; data: Record<string, unknown> }> = [];
  for (const item of hits) {
    const price = quotes[quoteKey(item)]!.price;
    // Claim the hit atomically so overlapping runs never double-notify.
    const { data: claimed } = await db
      .from('watchlist_items')
      .update({ alert_triggered_at: new Date().toISOString(), alert_price: price })
      .eq('id', item.id)
      .is('alert_triggered_at', null)
      .select('id');
    if (!claimed?.length) continue;

    const target = activeTarget(item)!;
    const verb = target.kind === 'buy' ? 'buy' : 'sell';
    const label = item.exchange === 'US' ? item.symbol : `${item.symbol} (${item.exchange})`;
    messages.push({
      user_id: item.user_id,
      title: `${label} hit your ${verb} price`,
      body: `Now ${money(price, item.exchange)} (your ${verb} target: ${money(target.price, item.exchange)})`,
      data: { itemId: item.id, symbol: item.symbol, kind: target.kind },
    });
  }

  const sent = await sendPushes(db, messages);
  return json({ checked: usSymbols.length + inKeys.length, hits: messages.length, sent, ...(errors.length ? { warning: errors.join(' ') } : {}) });
});

// deno-lint-ignore no-explicit-any
async function sendPushes(db: any, messages: Array<{ user_id: string; title: string; body: string; data: Record<string, unknown> }>) {
  if (!messages.length) return 0;
  const userIds = [...new Set(messages.map((m) => m.user_id))];
  const { data: tokens } = await db.from('push_tokens').select('token, user_id').in('user_id', userIds);
  if (!tokens?.length) return 0;

  const pushes = messages.flatMap((m) =>
    tokens
      .filter((t: { user_id: string }) => t.user_id === m.user_id)
      .map((t: { token: string }) => ({ to: t.token, title: m.title, body: m.body, data: m.data, sound: 'default', priority: 'high' })),
  );

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < pushes.length; i += 100) {
    const chunk = pushes.slice(i, i + 100);
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers, body: JSON.stringify(chunk) });
      const body = await res.json();
      (body?.data ?? []).forEach((ticket: { status: string; details?: { error?: string } }, idx: number) => {
        if (ticket.status === 'ok') sent++;
        else if (ticket.details?.error === 'DeviceNotRegistered') dead.push(chunk[idx].to);
      });
    } catch (e) {
      console.error('push send failed', e);
    }
  }
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  return sent;
}
