-- Multiple purchases per owned stock.
--
-- Each owned watchlist item has one or more purchases. The item's buy_price/quantity are kept as
-- the weighted AVERAGE COST and TOTAL SHARES of its purchases, maintained by triggers, so the
-- alert checker and profit/loss rules keep working unchanged.

create table public.purchases (
  id         uuid primary key default gen_random_uuid(),
  item_id    uuid not null references public.watchlist_items (id) on delete cascade,
  -- Copied from the item by a trigger; used for RLS. Deleting the item (or the user, which
  -- deletes the item) removes purchases through item_id.
  user_id    uuid not null default auth.uid(),
  price      numeric(14, 4) not null check (price > 0),
  quantity   numeric(18, 6) not null check (quantity > 0),
  bought_on  date not null default current_date check (bought_on > '1900-01-01' and bought_on <= current_date + 1),
  created_at timestamptz not null default now()
);

create index purchases_item_idx on public.purchases (item_id);
create index purchases_user_idx on public.purchases (user_id);

alter table public.watchlist_items add column purchase_count integer not null default 0;

alter table public.purchases enable row level security;

create policy "Users read own purchases" on public.purchases
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add purchases to own items" on public.purchases
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.watchlist_items w where w.id = item_id and w.user_id = (select auth.uid()) and w.status = 'owned')
  );
create policy "Users delete own purchases" on public.purchases
  for delete to authenticated using ((select auth.uid()) = user_id);
-- No update policy: to fix a mistake, delete the purchase and add it again.

-- Purchases always belong to the item's owner.
create or replace function public.purchases_set_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select user_id into new.user_id from public.watchlist_items where id = new.item_id;
  if new.user_id is null then
    raise exception 'Stock not found';
  end if;
  return new;
end;
$$;

create trigger purchases_set_owner
  before insert on public.purchases
  for each row execute function public.purchases_set_owner();

-- An owned stock must keep at least one purchase. (Removing the stock, or switching it back to
-- "watching", removes its purchases; at that point the item is gone or no longer owned.)
create or replace function public.purchases_keep_one()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.watchlist_items where id = old.item_id and status = 'owned')
     and (select count(*) from public.purchases where item_id = old.item_id) <= 1 then
    raise exception 'An owned stock needs at least one purchase' using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

create trigger purchases_keep_one
  before delete on public.purchases
  for each row execute function public.purchases_keep_one();

-- Recompute average cost and total shares whenever purchases change.
create or replace function public.purchases_recompute()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item uuid := coalesce(new.item_id, old.item_id);
  v_qty numeric;
  v_cost numeric;
  v_count integer;
begin
  select sum(quantity), sum(price * quantity), count(*) into v_qty, v_cost, v_count
  from public.purchases where item_id = v_item;

  if v_count > 0 then
    update public.watchlist_items
       set buy_price = round(v_cost / v_qty, 4), quantity = v_qty, purchase_count = v_count
     where id = v_item and status = 'owned';
  else
    update public.watchlist_items set purchase_count = 0 where id = v_item;
  end if;
  return null;
end;
$$;

create trigger purchases_recompute
  after insert or delete on public.purchases
  for each row execute function public.purchases_recompute();

-- Item side:
--  * becoming owned (new item, or watching -> owned) with a buy price + quantity creates the
--    first purchase from them;
--  * going back to watching (sold everything) clears the purchases.
create or replace function public.watchlist_items_sync_purchases()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'owned' and new.buy_price is not null and new.quantity is not null
     and not exists (select 1 from public.purchases where item_id = new.id) then
    insert into public.purchases (item_id, user_id, price, quantity)
    values (new.id, new.user_id, new.buy_price, new.quantity);
  elsif tg_op = 'UPDATE' and old.status = 'owned' and new.status = 'watching' then
    delete from public.purchases where item_id = new.id;
  end if;
  return null;
end;
$$;

create trigger watchlist_items_sync_purchases
  after insert or update of status, buy_price, quantity on public.watchlist_items
  for each row execute function public.watchlist_items_sync_purchases();

-- While a stock has purchases, its buy_price/quantity come only from them: ignore direct edits
-- from the app (pg_trigger_depth() = 1 means the change came straight from a client query).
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
  new.user_id := old.user_id;

  if pg_trigger_depth() = 1 then
    new.purchase_count := old.purchase_count;
    if old.status = 'owned' and new.status = 'owned' and old.purchase_count > 0 then
      new.buy_price := old.buy_price;
      new.quantity := old.quantity;
    end if;
  end if;
  return new;
end;
$$;

-- Move existing owned positions into purchases.
insert into public.purchases (item_id, user_id, price, quantity, bought_on)
select id, user_id, buy_price, quantity, created_at::date
from public.watchlist_items
where status = 'owned' and buy_price is not null and quantity is not null;
