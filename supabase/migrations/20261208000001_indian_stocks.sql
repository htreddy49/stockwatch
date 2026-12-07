-- Indian stocks (NSE/BSE) via Upstox, for the account holder's personal use.

-- ── Which market a stock trades on ──
alter table public.watchlist_items
  add column exchange text not null default 'US' check (exchange in ('US', 'NSE', 'BSE')),
  -- Upstox's id for the stock, e.g. NSE_EQ|INE002A01018. Required for NSE/BSE.
  add column instrument_key text check (instrument_key ~ '^(NSE|BSE)_EQ\|[A-Z0-9]{1,24}$');

alter table public.watchlist_items
  add constraint indian_needs_instrument_key check (
    (exchange = 'US' and instrument_key is null)
    or (exchange <> 'US' and instrument_key is not null and split_part(instrument_key, '_', 1) = exchange)
  );

-- Indian tickers can contain "&" (M&M) and be up to 20 characters.
alter table public.watchlist_items drop constraint watchlist_items_symbol_check;
alter table public.watchlist_items add constraint watchlist_items_symbol_check check (symbol ~ '^[A-Z0-9.&\-]{1,20}$');

-- The same ticker may exist on more than one exchange.
alter table public.watchlist_items drop constraint watchlist_items_user_id_symbol_key;
alter table public.watchlist_items add constraint watchlist_items_user_exchange_symbol_key unique (user_id, exchange, symbol);

-- ── The current Upstox access token ──
-- Upstox tokens expire every day at 03:30 IST. A new one arrives each morning through the
-- upstox-notifier function after you approve the request in the Upstox app.
-- Row-Level Security is on with NO policies: only the server (service role) can read or write it.
create table public.upstox_token (
  id           integer primary key default 1 check (id = 1),
  access_token text not null,
  upstox_user  text not null,
  received_at  timestamptz not null default now(),
  expires_at   timestamptz not null
);

alter table public.upstox_token enable row level security;
revoke all on public.upstox_token from anon, authenticated;
