create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  category text not null,
  price numeric(12,2) not null check (price >= 0),
  compare_at_price numeric(12,2) check (compare_at_price is null or compare_at_price >= price),
  image_url text,
  tag text,
  stock integer not null default 0 check (stock >= 0),
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_published_sort_idx on public.products (is_published, sort_order, created_at desc);
create index if not exists products_category_idx on public.products (category);

create table if not exists public.store_settings (
  id boolean primary key default true check (id = true),
  store_name text not null default 'Vendora',
  whatsapp text,
  contact_email text,
  currency text not null default 'MZN' check (currency = 'MZN'),
  featured_product_id uuid references public.products(id) on delete set null,
  announcement text,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  media_type text not null check (media_type in ('image','video')),
  storage_path text not null,
  public_url text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  phone text not null,
  whatsapp text not null,
  email text,
  province text not null,
  city text not null,
  bairro text not null,
  postal_code text not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('mpesa','emola')),
  payment_id text unique,
  payment_status text not null default 'pending' check (payment_status in ('pending','completed','failed','cancelled')),
  order_status text not null default 'new' check (order_status in ('new','confirmed','preparing','shipped','delivered','cancelled')),
  tracking_number text unique,
  shipped_at timestamptz,
  delivered_at timestamptz,
  tracking_carrier text,
  tracking_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);
create index if not exists orders_payment_status_idx on public.orders (payment_status, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items (order_id);

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'payted',
  event_id text not null,
  order_reference text,
  payment_id text,
  event_type text,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

create table if not exists public.order_tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null check (status in ('new','confirmed','preparing','shipped','in_transit','out_for_delivery','delivered','cancelled')),
  title text not null,
  description text,
  location text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists order_tracking_events_order_time_idx on public.order_tracking_events (order_id, occurred_at desc);

create or replace function public.is_store_admin()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' in ('admin','superadmin'), false);
$$;

create or replace function public.assign_order_tracking_number()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tracking_number is null or length(trim(new.tracking_number)) = 0 then
    new.tracking_number := 'VND-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
  end if;
  return new;
end;
$$;

create or replace function public.set_order_tracking_timestamps()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.order_status = 'shipped' and new.shipped_at is null then new.shipped_at := now(); end if;
  if new.order_status = 'delivered' and new.delivered_at is null then new.delivered_at := now(); end if;
  return new;
end;
$$;

create or replace function public.log_order_tracking_status()
returns trigger language plpgsql set search_path = '' as $$
declare v_title text; v_description text;
begin
  if tg_op = 'INSERT' then
    v_title := 'Encomenda recebida';
    v_description := 'A sua encomenda foi registada e aguarda confirmação.';
  elsif new.order_status is distinct from old.order_status then
    v_title := case new.order_status
      when 'confirmed' then 'Encomenda confirmada'
      when 'preparing' then 'Em preparação'
      when 'shipped' then 'Encomenda enviada'
      when 'delivered' then 'Encomenda entregue'
      when 'cancelled' then 'Encomenda cancelada'
      else 'Estado actualizado' end;
    v_description := case new.order_status
      when 'confirmed' then 'A loja confirmou a sua encomenda.'
      when 'preparing' then 'A sua encomenda está a ser preparada.'
      when 'shipped' then 'A encomenda foi expedida para entrega.'
      when 'delivered' then 'A encomenda foi entregue.'
      when 'cancelled' then 'A encomenda foi cancelada. Contacte a loja se precisar de ajuda.'
      else 'O estado da encomenda foi actualizado.' end;
  else return new;
  end if;
  insert into public.order_tracking_events(order_id, status, title, description, location)
  values (new.id, new.order_status, v_title, v_description, case when new.order_status = 'shipped' then new.city else null end);
  return new;
end;
$$;

drop trigger if exists orders_assign_tracking_number on public.orders;
create trigger orders_assign_tracking_number before insert on public.orders for each row execute function public.assign_order_tracking_number();
drop trigger if exists orders_set_tracking_timestamps on public.orders;
create trigger orders_set_tracking_timestamps before insert or update of order_status on public.orders for each row execute function public.set_order_tracking_timestamps();
drop trigger if exists orders_log_tracking_status on public.orders;
create trigger orders_log_tracking_status after insert or update of order_status on public.orders for each row execute function public.log_order_tracking_status();

create or replace function public.track_order(p_tracking_number text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype; v_items jsonb; v_events jsonb;
begin
  if p_tracking_number is null or length(trim(p_tracking_number)) < 10 or length(trim(p_tracking_number)) > 40 then return null; end if;
  select * into v_order from public.orders where upper(tracking_number) = upper(trim(p_tracking_number)) limit 1;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity, 'unit_price', oi.unit_price) order by oi.created_at), '[]'::jsonb)
    into v_items from public.order_items oi where oi.order_id = v_order.id;
  select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'title', e.title, 'description', e.description, 'location', e.location, 'occurred_at', e.occurred_at) order by e.occurred_at), '[]'::jsonb)
    into v_events from public.order_tracking_events e where e.order_id = v_order.id;
  return jsonb_build_object('reference', v_order.reference, 'tracking_number', v_order.tracking_number, 'order_status', v_order.order_status,
    'payment_status', v_order.payment_status, 'amount', v_order.amount, 'currency', 'MZN', 'created_at', v_order.created_at,
    'updated_at', v_order.updated_at, 'tracking_carrier', v_order.tracking_carrier, 'tracking_url', v_order.tracking_url,
    'shipped_at', v_order.shipped_at, 'delivered_at', v_order.delivered_at, 'items', v_items, 'events', v_events);
end;
$$;

create or replace function public.get_verified_email_order_history()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text; v_orders jsonb;
begin
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  if auth.uid() is null or v_email = '' or not exists (
    select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email and u.email_confirmed_at is not null
  ) then raise exception 'A verified email session is required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('reference', o.reference, 'tracking_number', o.tracking_number,
    'order_status', o.order_status, 'payment_status', o.payment_status, 'amount', o.amount,
    'created_at', o.created_at, 'updated_at', o.updated_at) order by o.created_at desc), '[]'::jsonb)
    into v_orders from public.orders o where lower(o.email) = v_email;
  return v_orders;
end;
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.store_settings enable row level security;
alter table public.media_assets enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.order_tracking_events enable row level security;

revoke all on public.profiles, public.products, public.store_settings, public.media_assets, public.orders, public.order_items, public.payment_webhook_events, public.order_tracking_events from anon, authenticated;
grant select on public.products, public.store_settings, public.media_assets to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.products, public.store_settings, public.media_assets, public.orders, public.order_items to authenticated;

drop policy if exists "Profiles read own" on public.profiles;
create policy "Profiles read own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Profiles update own" on public.profiles;
create policy "Profiles update own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "Published products are public" on public.products;
create policy "Published products are public" on public.products for select to anon, authenticated using (is_published or (select public.is_store_admin()));
drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products" on public.products for all to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));
drop policy if exists "Store settings are public" on public.store_settings;
create policy "Store settings are public" on public.store_settings for select to anon, authenticated using (true);
drop policy if exists "Admins manage store settings" on public.store_settings;
create policy "Admins manage store settings" on public.store_settings for all to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));
drop policy if exists "Published media is public" on public.media_assets;
create policy "Published media is public" on public.media_assets for select to anon, authenticated using (is_published or (select public.is_store_admin()));
drop policy if exists "Admins manage media" on public.media_assets;
create policy "Admins manage media" on public.media_assets for all to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));
drop policy if exists "Customers read own orders" on public.orders;
create policy "Customers read own orders" on public.orders for select to authenticated using ((select auth.uid()) = user_id or (select public.is_store_admin()));
drop policy if exists "Admins update orders" on public.orders;
create policy "Admins update orders" on public.orders for update to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));
drop policy if exists "Customers read own order items" on public.order_items;
create policy "Customers read own order items" on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = (select auth.uid()) or (select public.is_store_admin()))));
drop policy if exists "Admins manage order items" on public.order_items;
create policy "Admins manage order items" on public.order_items for all to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));
drop policy if exists "Tracking events visible only through tracking RPC" on public.order_tracking_events;
create policy "Tracking events visible only through tracking RPC" on public.order_tracking_events for select to anon, authenticated using (false);
drop policy if exists "Admins manage tracking events" on public.order_tracking_events;
create policy "Admins manage tracking events" on public.order_tracking_events for all to authenticated using ((select public.is_store_admin())) with check ((select public.is_store_admin()));

revoke all on function public.track_order(text) from public, authenticated;
grant execute on function public.track_order(text) to anon;
revoke all on function public.get_verified_email_order_history() from public, anon;
grant execute on function public.get_verified_email_order_history() to authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
comment on table public.payment_webhook_events is 'Idempotency ledger for signed payment-provider webhooks. Writes must use a trusted server/Edge Function with a secret key.';
