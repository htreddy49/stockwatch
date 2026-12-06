-- StockWatch schema: watchlist items + device push tokens.
-- Every table has Row-Level Security so a user can only ever touch their own rows.

-- ───────────────────────── watchlist_items ─────────────────────────
create table public.watchlist_items (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol             text not null check (symbol ~ '^[A-Z0-9.\-]{1,15}$'),
  name               text check (char_length(name) <= 200),
  status             text not null check (status in ('watching', 'owned')),

  -- "watching": the price the user wants to buy at
  buy_target         numeric(14, 4) check (buy_target > 0),
  -- "owned": what they paid, how many, and where they want to sell
  buy_price          numeric(14, 4) check (buy_price > 0),
  quantity           numeric(18, 6) check (quantity > 0),
  sell_target        numeric(14, 4) check (sell_target > 0),

  alert_enabled      boolean not null default true,
  -- Set when the alert fires; cleared automatically when the target/status changes.
  alert_triggered_at timestamptz,
  alert_price        numeric(14, 4),

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  unique (user_id, symbol),
  constraint watching_needs_buy_target check (status <> 'watching' or buy_target is not null),
  constraint owned_needs_position check (status <> 'owned' or (buy_price is not null and quantity is not null))
);

create index watchlist_items_user_idx on public.watchlist_items (user_id);
create index watchlist_items_armed_idx on public.watchlist_items (symbol)
  where alert_enabled and alert_triggered_at is null;

alter table public.watchlist_items enable row level security;

create policy "Users read own items" on public.watchlist_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own items" on public.watchlist_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own items" on public.watchlist_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own items" on public.watchlist_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Keep updated_at fresh and re-arm the alert whenever the user changes what they're waiting for.
create or replace function public.watchlist_items_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status
     or new.buy_target is distinct from old.buy_target
     or new.sell_target is distinct from old.sell_target then
    new.alert_triggered_at := null;
    new.alert_price := null;
  end if;
  -- The client may not change who owns a row.
  new.user_id := old.user_id;
  return new;
end;
$$;

create trigger watchlist_items_before_update
  before update on public.watchlist_items
  for each row execute function public.watchlist_items_before_update();

-- Cap the list size per user (protects the free stock-API quota).
create or replace function public.watchlist_items_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.watchlist_items where user_id = new.user_id) >= 50 then
    raise exception 'Watchlist limit reached (50 stocks)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger watchlist_items_limit
  before insert on public.watchlist_items
  for each row execute function public.watchlist_items_limit();

-- ───────────────────────── push_tokens ─────────────────────────
create table public.push_tokens (
  token      text primary key check (char_length(token) <= 255),
  user_id    uuid not null references auth.users (id) on delete cascade,
  platform   text check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

create policy "Users read own tokens" on public.push_tokens
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users delete own tokens" on public.push_tokens
  for delete to authenticated using ((select auth.uid()) = user_id);

-- A device token can move between accounts (log out, log in as someone else), which a plain
-- RLS upsert can't do, so registration goes through this function. It only ever assigns the
-- token to the caller.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), p_platform, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
