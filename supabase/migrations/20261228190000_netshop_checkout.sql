alter table public.payment_webhook_events alter column provider set default 'netshop';

create index if not exists order_items_product_id_idx on public.order_items(product_id);
create index if not exists store_settings_featured_product_id_idx on public.store_settings(featured_product_id);

-- Seed the original public catalogue so the store and checkout work on a fresh database.
insert into public.products (id,slug,name,description,category,price,image_url,tag,stock,is_published,sort_order)
values
('a1000000-0000-4000-8000-000000000001','oleo-cresce-brilha','Óleo Cresce & Brilha','Cuidado capilar para nutrir e dar brilho.','Haircare',24.90,'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=900&q=85','Mais vendido',100,true,1),
('a1000000-0000-4000-8000-000000000002','creme-firmeza-02','Creme Firmeza 02','Cuidado diário para a pele.','Skincare',32.00,'https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?w=900&q=85','Novo',100,true,2),
('a1000000-0000-4000-8000-000000000003','oleo-barba-forte','Óleo Barba Forte','Óleo de cuidado para a barba.','Barbear',19.90,'https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85','Novo',100,true,3),
('a1000000-0000-4000-8000-000000000004','balsamo-labios-glow','Bálsamo Lábios Glow','Bálsamo hidratante para os lábios.','Lábios',14.50,'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=900&q=85','Edição limitada',100,true,4)
on conflict (id) do update set
  slug=excluded.slug,name=excluded.name,description=excluded.description,category=excluded.category,
  price=excluded.price,image_url=excluded.image_url,tag=excluded.tag,
  is_published=excluded.is_published,sort_order=excluded.sort_order;

create or replace function public.create_checkout_order(
  p_reference text,
  p_order jsonb,
  p_items jsonb,
  p_method text,
  p_expected_amount numeric
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_order public.orders%rowtype;
  v_quantity integer;
  v_total numeric(12,2) := 0;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_method not in ('mpesa','emola') then raise exception 'invalid_payment_method'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_order_items';
  end if;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item->>'product_id','') = '' then raise exception 'invalid_product'; end if;
    v_quantity := coalesce((v_item->>'quantity')::integer, 1);
    if v_quantity < 1 or v_quantity > 50 then raise exception 'invalid_quantity'; end if;
    select * into v_product from public.products
      where id = (v_item->>'product_id')::uuid and is_published = true
      for update;
    if not found then raise exception 'product_unavailable'; end if;
    v_total := v_total + (v_product.price * v_quantity);
  end loop;
  v_total := round(v_total, 2);
  if abs(v_total - p_expected_amount) > 0.01 then
    raise exception 'cart_total_changed' using errcode = '22023';
  end if;
  insert into public.orders (
    reference, customer_name, phone, whatsapp, email, province, city, bairro,
    postal_code, amount, payment_method, payment_status, order_status
  ) values (
    p_reference,
    trim(p_order->>'customer_name'),
    trim(p_order->>'phone'),
    trim(p_order->>'whatsapp'),
    nullif(trim(coalesce(p_order->>'email','')),''),
    trim(p_order->>'province'),
    trim(p_order->>'city'),
    trim(p_order->>'bairro'),
    trim(p_order->>'postal_code'),
    v_total, p_method, 'pending', 'new'
  ) returning * into v_order;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := coalesce((v_item->>'quantity')::integer, 1);
    select * into v_product from public.products
      where id = (v_item->>'product_id')::uuid and is_published = true;
    insert into public.order_items(order_id, product_id, product_name, unit_price, quantity)
    values (v_order.id, v_product.id, v_product.name, v_product.price, v_quantity);
  end loop;
  return jsonb_build_object(
    'id', v_order.id,
    'reference', v_order.reference,
    'tracking_number', v_order.tracking_number,
    'amount', v_order.amount,
    'payment_status', v_order.payment_status,
    'order_status', v_order.order_status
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
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_status text;
  v_updated integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  v_status := lower(coalesce(p_status,'pending'));
  if v_status not in ('paid','failed','pending') then v_status := 'pending'; end if;
  insert into public.payment_webhook_events(
    provider, event_id, order_reference, payment_id, event_type, payload
  ) values (
    'netshop', left(coalesce(p_event_id,''),200), p_order_reference, p_payment_id,
    p_event_type, coalesce(p_payload,'{}'::jsonb)
  )
  on conflict (provider,event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then return false; end if;

  update public.orders
  set payment_status = case
        when payment_status <> 'pending' then payment_status
        when v_status = 'paid' then 'completed'
        when v_status = 'failed' then 'failed'
        else 'pending'
      end,
      payment_id = coalesce(nullif(p_payment_id,''), payment_id),
      order_status = case
        when payment_status = 'pending' and v_status = 'paid' then 'confirmed'
        else order_status
      end,
      updated_at = now()
  where (p_order_reference is not null and reference = p_order_reference)
     or (p_payment_id is not null and payment_id = p_payment_id);
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'order_not_found'; end if;

  update public.payment_webhook_events set processed_at = now() where id = v_event_id;
  return true;
end;
$$;
revoke all on function public.create_checkout_order(text,jsonb,jsonb,text,numeric) from public, anon, authenticated;
grant execute on function public.create_checkout_order(text,jsonb,jsonb,text,numeric) to service_role;
revoke all on function public.process_netshop_webhook(text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.process_netshop_webhook(text,text,text,text,text,jsonb) to service_role;
