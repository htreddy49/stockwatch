// Run: npx deno test --allow-env --allow-net=127.0.0.1 supabase/functions/tests/
// Exercises the Edge Function handlers with Finnhub, PostgREST and Expo Push faked via fetch.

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

const prices: Record<string, { c: number; pc: number }> = {
  AAPL: { c: 170, pc: 175 }, // below the 180 buy target -> hit
  MSFT: { c: 390, pc: 380 }, // below the 400 sell target -> no hit
  NVDA: { c: 510, pc: 500 }, // above the 500 sell target -> hit
};
const calls: Array<{ method: string; url: string; body?: unknown }> = [];

const items = [
  { id: 'i1', user_id: 'u1', symbol: 'AAPL', status: 'watching', buy_target: 180, buy_price: null, quantity: null, sell_target: null },
  { id: 'i2', user_id: 'u1', symbol: 'MSFT', status: 'owned', buy_target: null, buy_price: 300, quantity: 5, sell_target: 400 },
  { id: 'i3', user_id: 'u2', symbol: 'NVDA', status: 'owned', buy_target: null, buy_price: 400, quantity: '2', sell_target: '500' },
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
  assertEquals((await post('quotes', { action: 'quote', symbols: Array.from({ length: 51 }, (_, i) => `S${i}`) })).status, 400);
  assertEquals((await post('quotes', { action: 'nope' })).status, 400);
  assertEquals((await post('quotes', { action: 'search', query: '' })).status, 400);
});

Deno.test('quotes: search filters out odd symbols', async () => {
  const { results } = await (await post('quotes', { action: 'search', query: 'apple' })).json();
  assertEquals(results, [{ symbol: 'AAPL', name: 'APPLE INC', type: 'Common Stock' }]);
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
  assertEquals(out.hits, 2); // AAPL buy + NVDA sell, not MSFT
  assertEquals(out.sent, 1); // u2's token is dead

  const patched = calls.filter((c) => c.method === 'PATCH').map((c) => new URL(c.url).searchParams.get('id'));
  assertEquals(patched.sort(), ['eq.i1', 'eq.i3']);
  // The claim is conditional, so overlapping runs can't double-notify.
  assert(calls.filter((c) => c.method === 'PATCH').every((c) => new URL(c.url).searchParams.get('alert_triggered_at') === 'is.null'));

  const push = calls.find((c) => c.url.includes('exp.host'))!.body as Array<{ to: string; title: string; body: string }>;
  assertEquals(push.length, 2);
  const aapl = push.find((p) => p.to.includes('u1'))!;
  assertEquals(aapl.title, 'AAPL hit your buy price');
  assertEquals(aapl.body, 'Now $170.00 (your buy target: $180.00)');
  assertEquals(push.find((p) => p.to.includes('u2'))!.title, 'NVDA hit your sell price');

  assert(calls.some((c) => c.method === 'DELETE' && c.url.includes('push_tokens')));
});
