import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Quote, SymbolMatch, WatchlistInput, WatchlistItem } from './types';

/** Turn Supabase/Postgres errors into short messages a person can act on. */
export function friendlyError(e: unknown): string {
  const err = e as { message?: string; code?: string } | null;
  const msg = err?.message ?? String(e);
  if (err?.code === '23505') return 'That stock is already on your watchlist.';
  if (/limit reached/i.test(msg)) return 'You can track up to 50 stocks.';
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

export async function fetchQuotes(symbols: string[]): Promise<Record<string, Quote | null>> {
  if (!symbols.length) return {};
  const { quotes } = await invoke<{ quotes: Record<string, Quote | null> }>('quotes', { action: 'quote', symbols });
  return quotes;
}

export async function searchSymbols(query: string): Promise<SymbolMatch[]> {
  const { results } = await invoke<{ results: SymbolMatch[] }>('quotes', { action: 'search', query });
  return results;
}

// ─── Watchlist (Row-Level Security limits every query to the signed-in user) ───

const COLUMNS =
  'id, user_id, symbol, name, status, buy_target, buy_price, quantity, sell_target, alert_enabled, alert_triggered_at, alert_price, created_at, updated_at';

function normalize(row: Record<string, unknown>): WatchlistItem {
  // numeric columns arrive as strings or numbers depending on size; make them numbers.
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    ...(row as unknown as WatchlistItem),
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

export async function deleteAccount(): Promise<void> {
  await invoke('delete-account', {});
}
