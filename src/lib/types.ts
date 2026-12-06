import type { Status } from './rules';

export type { Status };

export interface WatchlistItem {
  id: string;
  user_id: string;
  symbol: string;
  name: string | null;
  status: Status;
  buy_target: number | null;
  buy_price: number | null;
  quantity: number | null;
  sell_target: number | null;
  alert_enabled: boolean;
  alert_triggered_at: string | null;
  alert_price: number | null;
  /** Number of purchases behind buy_price (average cost) and quantity (total shares). */
  purchase_count: number;
  created_at: string;
  updated_at: string;
}

export type WatchlistInput = Pick<
  WatchlistItem,
  'symbol' | 'name' | 'status' | 'buy_target' | 'buy_price' | 'quantity' | 'sell_target' | 'alert_enabled'
>;

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  previousClose: number;
  high: number;
  low: number;
  open: number;
  time: number;
}

export interface SymbolMatch {
  symbol: string;
  name: string;
  type: string;
}

export interface Purchase {
  id: string;
  item_id: string;
  price: number;
  quantity: number;
  bought_on: string; // YYYY-MM-DD
  created_at: string;
}
