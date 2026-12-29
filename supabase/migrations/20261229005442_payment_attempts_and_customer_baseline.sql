create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  order_reference text,
  payment_method text not null check (payment_method in ('mpesa','emola')),
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'attempted' check (status in ('attempted','pending','completed','failed')),
  provider_code text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_attempts_created_at_idx on public.payment_attempts(created_at desc);
create index if not exists payment_attempts_status_idx on public.payment_attempts(status);

alter table public.payment_attempts enable row level security;
revoke all on public.payment_attempts from anon, authenticated;
grant select on public.payment_attempts to authenticated;
grant select, insert, update on public.payment_attempts to service_role;
drop policy if exists "Admins can view payment attempts" on public.payment_attempts;
create policy "Admins can view payment attempts" on public.payment_attempts
for select to authenticated
using (
  coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin','superadmin')
);

create table if not exists public.store_metrics (
  metric_key text primary key,
  metric_value bigint not null check (metric_value >= 0),
  description text,
  updated_at timestamptz not null default now()
);
alter table public.store_metrics enable row level security;
revoke all on public.store_metrics from anon, authenticated;
grant select on public.store_metrics to authenticated;
grant select, insert, update on public.store_metrics to service_role;
drop policy if exists "Admins can view store metrics" on public.store_metrics;
create policy "Admins can view store metrics" on public.store_metrics
for select to authenticated
using (
  coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin','superadmin')
);
insert into public.store_metrics(metric_key, metric_value, description)
values ('historical_customer_baseline', 2407, 'Clientes acumulados na Vendora antes da migração para a nova plataforma')
on conflict (metric_key) do nothing;
