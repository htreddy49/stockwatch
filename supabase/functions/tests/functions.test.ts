// Run: npx deno test --allow-env --allow-net=127.0.0.1 supabase/functions/tests/
// Exercises the Edge Function handlers with Finnhub, Upstox, PostgREST, Auth and Expo Push faked via fetch.

import { assert, assertEquals } from 'jsr:@std/assert@1';

type Handler = (req: Request) => Response | Promise<Response>;
const handlers: Record<string, Handler> = {};
let loading = '';
// Capture handlers instead of starting servers.
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: Handler) => {
  handlers[loading] = h;
  return { finished: Promise.resolve(), shutdown() {} };
};

Deno.env.set('FINNHUB_API_KEY', 'test-key');
Deno.env.set('CRON_SECRET', 'cron-secret');
Deno.env.set('SUPABASE_URL', 'http://db.test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-role');
Deno.env.set('UPSTOX_CLIENT_ID', 'client-1');
Deno.env.set('UPSTOX_CLIENT_SECRET', 'client-secret');
Deno.env.set('UPSTOX_OWNER_EMAIL', 'Owner@Example.com');
Deno.env.set('UPSTOX_USER_ID', 'UPX1');

const RELIANCE = 'NSE_EQ|INE002A01018';
const TCS = 'BSE_EQ|INE467B01029';
const upstoxPrices: Record<string, { last_price: number; cp: number; name: string }> = {
  [RELIANCE]: { last_price: 2400, cp: 2450, name: 'NSE_EQ:RELIANCE' }, // below the 2500 buy target -> hit
  [TCS]: { last_price: 3900, cp: 3800, name: 'BSE_EQ:TCS' }, // below the 4000 sell target -> no hit
};
let upstoxToken: { access_token: string; expires_at: string } | null = { access_token: 'good-token', expires_at: '2999-01-01T00:00:00Z' };

const prices: Record<string, { c: number; pc: number }> = {
  AAPL: { c: 170, pc: 175 }, // below the 180 buy target -> hit
  MSFT: { c: 390, pc: 380 }, // below the 400 sell target -> no hit
  NVDA: { c: 510, pc: 500 }, // above the 500 sell target -> hit
};
const calls: Array<{ method: string; url: string; body?: unknown }> = [];

const items = [
  { id: 'i1', user_id: 'u1', symbol: 'AAPL', exchange: 'US', instrument_key: null, status: 'watching', buy_target: 180, buy_price: null, quantity: null, sell_target: null },
  { id: 'i2', user_id: 'u1', symbol: 'MSFT', exchange: 'US', instrument_key: null, status: 'owned', buy_target: null, buy_price: 300, quantity: 5, sell_target: 400 },
  { id: 'i3', user_id: 'u2', symbol: 'NVDA', exchange: 'US', instrument_key: null, status: 'owned', buy_target: null, buy_price: 400, quantity: '2', sell_target: '500' },
  { id: 'i4', user_id: 'u1', symbol: 'RELIANCE', exchange: 'NSE', instrument_key: RELIANCE, status: 'watching', buy_target: '2500', buy_price: null, quantity: null, sell_target: null },
  { id: 'i5', user_id: 'u1', symbol: 'TCS', exchange: 'BSE', instrument_key: TCS, status: 'owned', buy_target: null, buy_price: 3000, quantity: 1, sell_target: 4000 },
];

globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const body = req.method === 'GET' ? undefined : await req.text().then((t) => (t ? JSON.parse(t) : undefined));
  calls.push({ method: req.method, url: req.url, body });
  const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });

  if (url.host === 'finnhub.io' && url.pathname.endsWith('/quote')) {
    assertEquals(req.headers.get('X-Finnhub-Token'), 'test-key');
    const p = prices[url.searchParams.get('symbol')!] ?? { c: 0, pc: 0 };
    return ok({ c: p.c, pc: p.pc, d: p.c - p.pc, dp: ((p.c - p.pc) / (p.pc || 1)) * 100, h: 0, l: 0, o: 0, t: 1 });
  }
  if (url.host === 'finnhub.io' && url.pathname.endsWith('/search')) {
    return ok({ result: [{ symbol: 'AAPL', description: 'APPLE INC', type: 'Common Stock' }, { symbol: '^GSPC', description: 'S&P 500', type: 'Index' }] });
  }
  if (url.host === 'api.upstox.com') {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    if (url.pathname.startsWith('/v3/login/auth/token/request/')) {
      assertEquals(url.pathname.split('/').pop(), 'client-1');
      assertEquals((body as { client_secret: string }).client_secret, 'client-secret');
      return ok({ status: 'success', data: { authorization_expiry: '1', notifier_url: 'x' } });
    }
    if (token !== 'good-token' && token !== 'other-user-token') return new Response('{}', { status: 401 });
    if (url.pathname === '/v2/user/profile') return ok({ status: 'success', data: { user_id: token === 'good-token' ? 'UPX1' : 'UPX2' } });
    if (url.pathname === '/v3/market-quote/ltp') {
      const keys = url.searchParams.get('instrument_key')!.split(',');
      const data: Record<string, unknown> = {};
      for (const k of keys) {
        const p = upstoxPrices[k];
        if (p) data[p.name] = { last_price: p.last_price, cp: p.cp, instrument_token: k, ltq: 1, volume: 1 };
      }
      return ok({ status: 'success', data });
    }
    if (url.pathname === '/v2/instruments/search') {
      assertEquals(url.searchParams.get('exchanges'), 'NSE,BSE');
      return ok({
        status: 'success',
        data: [
          { instrument_key: RELIANCE, trading_symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES LTD', exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ' },
          { instrument_key: 'NSE_FO|12345', trading_symbol: 'RELIANCE FUT', name: 'RELIANCE FUT', exchange: 'NSE', segment: 'NSE_FO', instrument_type: 'FUT' },
        ],
      });
    }
  }
  if (url.host === 'db.test' && url.pathname === '/auth/v1/user') {
    const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    if (jwt === 'owner-jwt') return ok({ id: 'u1', email: 'owner@example.com', aud: 'authenticated' });
    if (jwt === 'other-jwt') return ok({ id: 'u2', email: 'someone@example.com', aud: 'authenticated' });
    return new Response(JSON.stringify({ msg: 'bad jwt' }), { status: 401, headers: { 'content-type': 'application/json' } });
  }
  if (url.host === 'db.test' && url.pathname === '/rest/v1/upstox_token' && req.method === 'GET') {
    const wantsObject = (req.headers.get('Accept') ?? '').includes('vnd.pgrst.object');
    if (wantsObject) return upstoxToken ? ok({ ...upstoxToken, received_at: 'r' }) : new Response('{}', { status: 406 });
    return ok(upstoxToken ? [{ ...upstoxToken, received_at: 'r' }] : []);
  }
  if (url.host === 'db.test' && url.pathname === '/rest/v1/upstox_token' && req.method === 'POST') {
    upstoxToken = body as typeof upstoxToken;
    return new Response(null, { status: 201 });
  }
  if (url.host === 'db.test' && url.pathname === '/rest/v1/watchlist_items' && req.method === 'GET') return ok(items);
  if (url.host === 'db.test' && url.pathname === '/rest/v1/watchlist_items' && req.method === 'PATCH') {
    return ok([{ id: url.searchParams.get('id')!.replace('eq.', '') }]);
  }
  if (url.host === 'db.test' && url.pathname === '/rest/v1/push_tokens' && req.method === 'GET') {
    return ok([{ token: 'ExponentPushToken[u1]', user_id: 'u1' }, { token: 'ExponentPushToken[u2]', user_id: 'u2' }]);
  }
  if (url.host === 'db.test' && url.pathname === '/rest/v1/push_tokens' && req.method === 'DELETE') return ok([]);
  if (url.host === 'exp.host') {
    const msgs = body as Array<{ to: string }>;
    return ok({ data: msgs.map((m) => (m.to.includes('u2') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) });
  }
  throw new Error(`Unexpected fetch ${req.method} ${req.url}`);
}) as typeof fetch;

loading = 'quotes';
await import('../quotes/index.ts');
loading = 'check-alerts';
await import('../check-alerts/index.ts');
loading = 'upstox-notifier';
await import('../upstox-notifier/index.ts');
loading = 'upstox-token-request';
await import('../upstox-token-request/index.ts');

const post = (fn: string, body: unknown, headers: Record<string, string> = {}, query = '') =>
  handlers[fn](new Request(`http://local/${fn}${query}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));

Deno.test('quotes: returns normalized quotes, null for unknown symbols', async () => {
  const res = await post('quotes', { action: 'quote', symbols: ['aapl', 'ZZZZ'] });
  assertEquals(res.status, 200);
  const { quotes } = await res.json();
  assertEquals(quotes.AAPL.price, 170);
  assertEquals(quotes.AAPL.previousClose, 175);
  assertEquals(quotes.AAPL.change, -5);
  assertEquals(quotes.ZZZZ, null);
});

Deno.test('quotes: rejects bad input', async () => {
  assertEquals((await post('quotes', { action: 'quote', symbols: ['AAPL;DROP'] })).status, 400);
  assertEquals((await post('quotes', { action: 'quote', symbols: Array.from({ length: 61 }, (_, i) => `S${i}`) })).status, 400);
  assertEquals((await post('quotes', { action: 'nope' })).status, 400);
  assertEquals((await post('quotes', { action: 'search', query: '' })).status, 400);
});

Deno.test('quotes: search filters out odd symbols', async () => {
  const { results } = await (await post('quotes', { action: 'search', query: 'apple' })).json();
  assertEquals(results, [{ symbol: 'AAPL', name: 'APPLE INC', type: 'Common Stock', exchange: 'US', instrument_key: null }]);
});

Deno.test('quotes: mixes US (Finnhub) and Indian (Upstox) prices in one call', async () => {
  const res = await post('quotes', { action: 'quote', symbols: ['AAPL', RELIANCE, 'NSE_EQ|INE000000000'] });
  const { quotes, warning } = await res.json();
  assertEquals(res.status, 200);
  assertEquals(warning, undefined);
  assertEquals(quotes.AAPL.price, 170);
  assertEquals(quotes[RELIANCE].price, 2400);
  assertEquals(quotes[RELIANCE].previousClose, 2450);
  assertEquals(quotes[RELIANCE].change, -50);
  assertEquals(quotes['NSE_EQ|INE000000000'], null);
});

Deno.test('quotes: Indian search keeps only NSE/BSE equities', async () => {
  const { results } = await (await post('quotes', { action: 'search', query: 'reliance', market: 'IN' })).json();
  assertEquals(results, [{ symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES LTD', type: 'EQ', exchange: 'NSE', instrument_key: RELIANCE }]);
});

Deno.test('quotes: without an Upstox token, US prices still come back with a warning', async () => {
  const saved = upstoxToken;
  upstoxToken = { access_token: 'good-token', expires_at: '2000-01-01T00:00:00Z' }; // expired
  try {
    const res = await post('quotes', { action: 'quote', symbols: ['AAPL', RELIANCE] });
    const { quotes, warning } = await res.json();
    assertEquals(quotes.AAPL.price, 170);
    assertEquals(quotes[RELIANCE], null);
    assert(warning?.includes('Upstox'));
    assertEquals((await post('quotes', { action: 'search', query: 'tcs', market: 'IN' })).status, 503);
  } finally {
    upstoxToken = saved;
  }
});

Deno.test('check-alerts: refuses calls without the cron secret', async () => {
  assertEquals((await post('check-alerts', {})).status, 401);
  assertEquals((await post('check-alerts', {}, { 'x-cron-secret': 'wrong' })).status, 401);
});

Deno.test('check-alerts: notifies only the hit targets and prunes dead tokens', async () => {
  calls.length = 0;
  const res = await post('check-alerts', {}, { 'x-cron-secret': 'cron-secret' }, '?force=1');
  const out = await res.json();
  assertEquals(res.status, 200, JSON.stringify(out));
  assertEquals(out.hits, 3); // AAPL buy + NVDA sell + RELIANCE buy, not MSFT or TCS
  assertEquals(out.sent, 2); // both of u1's alerts; u2's token is dead

  const patched = calls.filter((c) => c.method === 'PATCH').map((c) => new URL(c.url).searchParams.get('id'));
  assertEquals(patched.sort(), ['eq.i1', 'eq.i3', 'eq.i4']);
  // The claim is conditional, so overlapping runs can't double-notify.
  assert(calls.filter((c) => c.method === 'PATCH').every((c) => new URL(c.url).searchParams.get('alert_triggered_at') === 'is.null'));

  const push = calls.find((c) => c.url.includes('exp.host'))!.body as Array<{ to: string; title: string; body: string }>;
  assertEquals(push.length, 3);
  const aapl = push.find((p) => p.title.startsWith('AAPL'))!;
  assertEquals(aapl.title, 'AAPL hit your buy price');
  const rel = push.find((p) => p.title.startsWith('RELIANCE'))!;
  assertEquals(rel.title, 'RELIANCE (NSE) hit your buy price');
  assertEquals(rel.body, 'Now ₹2400.00 (your buy target: ₹2500.00)');
  assertEquals(aapl.body, 'Now $170.00 (your buy target: $180.00)');
  assertEquals(push.find((p) => p.to.includes('u2'))!.title, 'NVDA hit your sell price');

  assert(calls.some((c) => c.method === 'DELETE' && c.url.includes('push_tokens')));
});


Deno.test('upstox-notifier: stores a genuine token for our client and user only', async () => {
  const send = (b: unknown) => post('upstox-notifier', b);
  assertEquals((await send({ client_id: 'someone-else', user_id: 'UPX1', access_token: 'good-token' })).status, 403);
  assertEquals((await send({ client_id: 'client-1', user_id: 'UPX1', access_token: 'forged' })).status, 403);
  assertEquals((await send({ client_id: 'client-1', user_id: 'UPX2', access_token: 'other-user-token' })).status, 403);
  assertEquals((await send({ client_id: 'client-1', user_id: 'UPX1' })).status, 400);

  const saved = upstoxToken;
  upstoxToken = null;
  const res = await send({ client_id: 'client-1', user_id: 'UPX1', access_token: 'good-token', message_type: 'access_token' });
  assertEquals(res.status, 200);
  const stored = upstoxToken as unknown as { id: number; access_token: string; upstox_user: string; expires_at: string };
  assertEquals(stored.id, 1);
  assertEquals(stored.access_token, 'good-token');
  assertEquals(stored.upstox_user, 'UPX1');
  assertEquals(new Date(stored.expires_at).getUTCHours(), 22);
  upstoxToken = saved;
});

Deno.test('upstox-token-request: cron and owner can request; others see nothing', async () => {
  const call = (b: unknown, headers: Record<string, string>) => post('upstox-token-request', b, headers);
  assertEquals((await call({}, { 'x-cron-secret': 'wrong' })).status, 401);
  assertEquals((await (await call({}, { 'x-cron-secret': 'cron-secret' })).json()).requested, true);

  assertEquals((await call({ action: 'status' }, {})).status, 401);
  assertEquals((await call({ action: 'status' }, { Authorization: 'Bearer junk' })).status, 401);
  assertEquals(await (await call({ action: 'request' }, { Authorization: 'Bearer other-jwt' })).json(), { available: false });

  const status = await (await call({ action: 'status' }, { Authorization: 'Bearer owner-jwt' })).json();
  assertEquals(status.available, true);
  assertEquals(status.connected, true);
  assertEquals((await (await call({ action: 'request' }, { Authorization: 'Bearer owner-jwt' })).json()).requested, true);
});

Deno.test('check-alerts: helpers', async () => {
  const { nextUpstoxExpiry } = await import('../_shared/upstox.ts');
  assertEquals(nextUpstoxExpiry(new Date('2026-12-07T10:00:00Z')).toISOString(), '2026-12-07T22:00:00.000Z');
  assertEquals(nextUpstoxExpiry(new Date('2026-12-07T23:00:00Z')).toISOString(), '2026-12-08T22:00:00.000Z');
});
