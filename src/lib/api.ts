import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Market, Purchase, Quote, SymbolMatch, UpstoxStatus, WatchlistInput, WatchlistItem } from './types';

/** Turn Supabase/Postgres errors into short messages a person can act on. */
export function friendlyError(e: unknown): string {
  const err = e as { message?: string; code?: string } | null;
  const msg = err?.message ?? String(e);
  if (err?.code === '23505') return 'That stock is already on your watchlist.';
  if (/limit reached/i.test(msg)) return 'You can track up to 50 stocks.';
  if (/at least one purchase/i.test(msg)) return 'A stock you own needs at least one purchase. To remove it, use “Remove from watchlist”.';
  if (/Failed to fetch|Network request failed/i.test(msg)) return 'No connection. Check your internet and try again.';
  return msg;
}

async function invoke<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const detail = await error.context.json().catch(() => null);
      throw new Error(detail?.error ?? error.message);
    }
    throw error;
  }
  return data as T;
}

// ─── Stock data (via our Edge Function; the API key stays on the server) ───

/**
 * Prices keyed by quote key (see quoteKey in rules: ticker for US, Upstox instrument key for India).
 * `warning` is set when one market couldn't be priced (e.g. Upstox not connected today).
 */
export async function fetchQuotes(keys: string[]): Promise<{ quotes: Record<string, Quote | null>; warning?: string }> {
  if (!keys.length) return { quotes: {} };
  return invoke<{ quotes: Record<string, Quote | null>; warning?: string }>('quotes', { action: 'quote', symbols: keys });
}

export async function searchSymbols(query: string, market: Market = 'US'): Promise<SymbolMatch[]> {
  const { results } = await invoke<{ results: SymbolMatch[] }>('quotes', { action: 'search', query, market });
  return results;
}

// ─── Upstox connection (only the account named in UPSTOX_OWNER_EMAIL sees it) ───

export async function getUpstoxStatus(): Promise<UpstoxStatus> {
  return invoke<UpstoxStatus>('upstox-token-request', { action: 'status' });
}

export async function requestUpstoxLogin(): Promise<void> {
  await invoke('upstox-token-request', { action: 'request' });
}

// ─── Watchlist (Row-Level Security limits every query to the signed-in user) ───

const COLUMNS =
  'id, user_id, symbol, name, exchange, instrument_key, status, buy_target, buy_price, quantity, sell_target, alert_enabled, alert_triggered_at, alert_price, purchase_count, created_at, updated_at';

function normalize(row: Record<string, unknown>): WatchlistItem {
  // numeric columns arrive as strings or numbers depending on size; make them numbers.
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    ...(row as unknown as WatchlistItem),
    exchange: ((row.exchange as string) ?? 'US') as WatchlistItem['exchange'],
    buy_target: num(row.buy_target),
    buy_price: num(row.buy_price),
    quantity: num(row.quantity),
    sell_target: num(row.sell_target),
    alert_price: num(row.alert_price),
  };
}

export async function listItems(): Promise<WatchlistItem[]> {
  const { data, error } = await supabase.from('watchlist_items').select(COLUMNS).order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(normalize);
}

export async function getItem(id: string): Promise<WatchlistItem | null> {
  const { data, error } = await supabase.from('watchlist_items').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? normalize(data) : null;
}

export async function createItem(input: WatchlistInput): Promise<WatchlistItem> {
  const { data, error } = await supabase.from('watchlist_items').insert(input).select(COLUMNS).single();
  if (error) throw error;
  return normalize(data);
}

export async function updateItem(id: string, patch: Partial<WatchlistInput> & { alert_triggered_at?: null }): Promise<WatchlistItem> {
  const { data, error } = await supabase.from('watchlist_items').update(patch).eq('id', id).select(COLUMNS).single();
  if (error) throw error;
  return normalize(data);
}

export async function deleteItem(id: string): Promise<void> {
  const { error } = await supabase.from('watchlist_items').delete().eq('id', id);
  if (error) throw error;
}

// ─── Purchases (each buy of an owned stock; the database keeps the average cost up to date) ───

export async function listPurchases(itemId: string): Promise<Purchase[]> {
  const { data, error } = await supabase
    .from('purchases')
    .select('id, item_id, price, quantity, bought_on, created_at')
    .eq('item_id', itemId)
    .order('bought_on', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, price: Number(r.price), quantity: Number(r.quantity) }));
}

export async function addPurchase(itemId: string, p: { price: number; quantity: number; bought_on: string }): Promise<void> {
  const { error } = await supabase.from('purchases').insert({ item_id: itemId, ...p });
  if (error) throw error;
}

export async function deletePurchase(id: string): Promise<void> {
  const { error } = await supabase.from('purchases').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAccount(): Promise<void> {
  await invoke('delete-account', {});
}
