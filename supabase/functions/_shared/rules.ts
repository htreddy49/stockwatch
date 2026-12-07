// Pure business rules shared by the app (src/lib) and the Edge Functions.
// No imports: this file must run unchanged in React Native, the browser, Node and Deno.

export type Status = 'watching' | 'owned';

export interface Position {
  status: Status;
  buy_target: number | null;
  buy_price: number | null;
  quantity: number | null;
  sell_target: number | null;
}

export type AlertKind = 'buy' | 'sell';

/** Which alert (if any) the item is waiting for, and at what price. */
export function activeTarget(item: Position): { kind: AlertKind; price: number } | null {
  if (item.status === 'watching' && item.buy_target != null) {
    return { kind: 'buy', price: Number(item.buy_target) };
  }
  if (item.status === 'owned' && item.sell_target != null) {
    return { kind: 'sell', price: Number(item.sell_target) };
  }
  return null;
}

/**
 * Has the current price reached the target?
 * Buy: price fell to (or below) the buy target. Sell: price rose to (or above) the sell target.
 */
export function isTargetHit(item: Position, price: number): boolean {
  const target = activeTarget(item);
  if (!target || !Number.isFinite(price) || price <= 0) return false;
  return target.kind === 'buy' ? price <= target.price : price >= target.price;
}

/** Profit/loss on an owned position at `price`. Null when the item isn't owned. */
export function profitLoss(
  item: Position,
  price: number,
): { amount: number; percent: number; cost: number; value: number } | null {
  if (item.status !== 'owned' || item.buy_price == null || item.quantity == null) return null;
  const buy = Number(item.buy_price);
  const qty = Number(item.quantity);
  const cost = buy * qty;
  const value = price * qty;
  const amount = value - cost;
  const percent = buy > 0 ? ((price - buy) / buy) * 100 : 0;
  return { amount, percent, cost, value };
}

/** How far the price still has to move to reach the target, as % of the current price. */
export function distanceToTarget(item: Position, price: number): number | null {
  const target = activeTarget(item);
  if (!target || price <= 0) return null;
  return ((target.price - price) / price) * 100;
}

/** Regular US market session: Mon–Fri 09:30–16:00 America/New_York (holidays not handled). */
export function isUsMarketOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = get('weekday');
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

// ───────────────────────── Markets ─────────────────────────

export type Exchange = 'US' | 'NSE' | 'BSE';

/** NSE/BSE regular session: Mon–Fri 09:15–15:30 Asia/Kolkata (holidays not handled). */
export function isIndianMarketOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = get('weekday');
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  return minutes >= 9 * 60 + 15 && minutes < 15 * 60 + 30;
}

export function isMarketOpen(exchange: Exchange, now: Date = new Date()): boolean {
  return exchange === 'US' ? isUsMarketOpen(now) : isIndianMarketOpen(now);
}

export function currencyOf(exchange: Exchange): 'USD' | 'INR' {
  return exchange === 'US' ? 'USD' : 'INR';
}

/**
 * The id used to ask for a stock's price: the ticker for US stocks (Finnhub), the Upstox
 * instrument key for Indian ones (it contains "|", e.g. NSE_EQ|INE002A01018).
 */
export function quoteKey(item: { exchange?: Exchange | null; symbol: string; instrument_key?: string | null }): string {
  return item.exchange && item.exchange !== 'US' && item.instrument_key ? item.instrument_key : item.symbol;
}

export function isIndianKey(key: string): boolean {
  return /^(NSE|BSE)_EQ\|[A-Z0-9]{1,24}$/.test(key);
}
