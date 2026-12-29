create index if not exists payment_attempts_order_id_idx on public.payment_attempts(order_id);
drop policy if exists "Admins can view payment attempts" on public.payment_attempts;
create policy "Admins can view payment attempts" on public.payment_attempts
for select to authenticated
using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('admin','superadmin'));
drop policy if exists "Admins can view store metrics" on public.store_metrics;
create policy "Admins can view store metrics" on public.store_metrics
for select to authenticated
using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('admin','superadmin'));
