// Called every minute by pg_cron (see migrations/*_alert_schedule.sql).
// Finds armed targets, checks live prices, marks hits and sends push notifications.
//
// Auth: header `x-cron-secret` must equal the CRON_SECRET function secret.
// Add `?force=1` to run outside market hours (handy for testing).

import { createClient } from 'npm:@supabase/supabase-js@2';
import { getQuotes } from '../_shared/finnhub.ts';
import { json, safeEqual } from '../_shared/http.ts';
import { activeTarget, isTargetHit, isUsMarketOpen, type Position } from '../_shared/rules.ts';

interface ItemRow extends Position {
  id: string;
  user_id: string;
  symbol: string;
}

// Finnhub free tier allows ~60 calls/minute; leave headroom for the app's own refreshes.
const MAX_SYMBOLS_PER_RUN = 40;

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  const given = req.headers.get('x-cron-secret') ?? '';
  if (!secret || !safeEqual(given, secret)) return json({ error: 'Unauthorized' }, 401);

  const force = new URL(req.url).searchParams.get('force') === '1';
  if (!force && !isUsMarketOpen()) return json({ skipped: 'market closed' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: items, error } = await db
    .from('watchlist_items')
    .select('id, user_id, symbol, status, buy_target, buy_price, quantity, sell_target')
    .eq('alert_enabled', true)
    .is('alert_triggered_at', null)
    .or('and(status.eq.watching,buy_target.not.is.null),and(status.eq.owned,sell_target.not.is.null)')
    .order('updated_at', { ascending: true })
    .limit(2000);
  if (error) return json({ error: error.message }, 500);
  if (!items?.length) return json({ checked: 0, hits: 0 });

  // Rotate which symbols get checked if there are more than the per-run budget.
  const allSymbols = [...new Set(items.map((i) => i.symbol))].sort();
  const minute = Math.floor(Date.now() / 60_000);
  const start = allSymbols.length > MAX_SYMBOLS_PER_RUN ? (minute * MAX_SYMBOLS_PER_RUN) % allSymbols.length : 0;
  const symbols = [...allSymbols.slice(start), ...allSymbols.slice(0, start)].slice(0, MAX_SYMBOLS_PER_RUN);

  let quotes;
  try {
    quotes = await getQuotes(symbols, 5);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }

  const hits = (items as ItemRow[]).filter((i) => {
    const q = quotes[i.symbol];
    return q && isTargetHit(i, q.price);
  });

  const messages: Array<{ user_id: string; title: string; body: string; data: Record<string, unknown> }> = [];
  for (const item of hits) {
    const price = quotes[item.symbol]!.price;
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
    messages.push({
      user_id: item.user_id,
      title: `${item.symbol} hit your ${verb} price`,
      body: `Now $${price.toFixed(2)} (your ${verb} target: $${target.price.toFixed(2)})`,
      data: { itemId: item.id, symbol: item.symbol, kind: target.kind },
    });
  }

  const sent = await sendPushes(db, messages);
  return json({ checked: symbols.length, hits: messages.length, sent });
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
