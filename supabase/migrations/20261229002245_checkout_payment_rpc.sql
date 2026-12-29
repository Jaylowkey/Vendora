-- Checkout and payment webhook RPCs used by the Vendora server.
-- These functions run as the caller (service_role), not SECURITY DEFINER.
create or replace function public.create_checkout_order(
  p_reference text,
  p_order jsonb,
  p_items jsonb,
  p_method text,
  p_expected_amount numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_order_id uuid;
  v_total numeric(12,2) := 0;
  v_quantity integer;
  v_tracking_number text;
begin
  if p_reference is null or length(trim(p_reference)) < 8 or length(p_reference) > 100 then
    raise exception 'invalid_reference';
  end if;
  if p_method not in ('mpesa', 'emola') then
    raise exception 'invalid_payment_method';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items';
  end if;
  if coalesce(trim(p_order->>'customer_name'), '') = ''
     or coalesce(trim(p_order->>'phone'), '') = ''
     or coalesce(trim(p_order->>'whatsapp'), '') = ''
     or coalesce(trim(p_order->>'province'), '') = ''
     or coalesce(trim(p_order->>'city'), '') = ''
     or coalesce(trim(p_order->>'bairro'), '') = ''
     or coalesce(trim(p_order->>'postal_code'), '') = '' then
    raise exception 'invalid_customer_details';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item->>'product_id', '') !~* '^[0-9a-f-]{36}$' then
      raise exception 'invalid_product';
    end if;
    v_quantity := coalesce((v_item->>'quantity')::integer, 1);
    if v_quantity < 1 or v_quantity > 50 then raise exception 'invalid_quantity'; end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and is_published = true
    for share;

    if not found then raise exception 'product_unavailable'; end if;
    if v_product.stock < v_quantity then raise exception 'product_unavailable'; end if;
    v_total := v_total + (v_product.price * v_quantity);
  end loop;

  v_total := round(v_total, 2);
  if p_expected_amount is null or abs(v_total - round(p_expected_amount, 2)) > 0.01 then
    raise exception 'cart_total_changed';
  end if;

  insert into public.orders (
    reference, customer_name, phone, whatsapp, email, province, city, bairro,
    postal_code, amount, payment_method, payment_status, order_status
  ) values (
    p_reference, trim(p_order->>'customer_name'), trim(p_order->>'phone'),
    trim(p_order->>'whatsapp'), nullif(trim(p_order->>'email'), ''),
    trim(p_order->>'province'), trim(p_order->>'city'), trim(p_order->>'bairro'),
    trim(p_order->>'postal_code'), v_total, p_method, 'pending', 'new'
  )
  returning id, tracking_number into v_order_id, v_tracking_number;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := coalesce((v_item->>'quantity')::integer, 1);
    select * into v_product from public.products
    where id = (v_item->>'product_id')::uuid and is_published = true;
    insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
    values (v_order_id, v_product.id, v_product.name, v_product.price, v_quantity);
  end loop;

  return jsonb_build_object(
    'id', v_order_id,
    'reference', p_reference,
    'tracking_number', v_tracking_number,
    'amount', v_total
  );
end;
$$;

create or replace function public.process_netshop_webhook(
  p_event_id text,
  p_order_reference text,
  p_payment_id text,
  p_event_type text,
  p_status text,
  p_payload jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_event_id text := coalesce(nullif(trim(p_event_id), ''), md5(coalesce(p_payload, '{}'::jsonb)::text));
  v_inserted_id uuid;
begin
  if p_status not in ('paid', 'failed', 'pending') then
    raise exception 'invalid_payment_status';
  end if;
  insert into public.payment_webhook_events (
    provider, event_id, order_reference, payment_id, event_type, payload
  ) values (
    'netshop', v_event_id, nullif(p_order_reference, ''), nullif(p_payment_id, ''),
    p_event_type, coalesce(p_payload, '{}'::jsonb)
  )
  on conflict (provider, event_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then return true; end if;

  select * into v_order
  from public.orders
  where (nullif(p_order_reference, '') is not null and reference = p_order_reference)
     or (nullif(p_payment_id, '') is not null and payment_id = p_payment_id)
  order by created_at desc
  limit 1
  for update;

  if not found then raise exception 'order_not_found_for_payment'; end if;

  update public.orders
  set payment_id = coalesce(nullif(p_payment_id, ''), payment_id),
      payment_status = case
        when p_status = 'paid' then 'completed'
        when p_status = 'failed' then 'failed'
        else payment_status
      end,
      order_status = case when p_status = 'paid' then 'confirmed' else order_status end,
      updated_at = now()
  where id = v_order.id and payment_status = 'pending';

  update public.payment_webhook_events
  set processed_at = now()
  where id = v_inserted_id;

  return true;
end;
$$;

revoke execute on function public.create_checkout_order(text, jsonb, jsonb, text, numeric) from public, anon, authenticated;
revoke execute on function public.process_netshop_webhook(text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_checkout_order(text, jsonb, jsonb, text, numeric) to service_role;
grant execute on function public.process_netshop_webhook(text, text, text, text, text, jsonb) to service_role;
