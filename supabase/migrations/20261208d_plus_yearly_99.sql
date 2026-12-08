-- Plus for customers is $99 a year. There is no monthly Plus.
-- plus_cents is kept only for app versions that still show a monthly figure: it's the yearly price over 12,
-- and any order they start is a yearly one.
update settings set value = '9900' where key = 'plus_year_cents';
update settings set value = '825' where key = 'plus_cents';

create or replace function public.plus_request(p_months integer default 12)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o plus_orders;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- Yearly only. Older app versions may still ask for 1 month: they get the yearly order.
  update plus_orders set status = 'cancelled' where customer_id = auth.uid() and status = 'requested' and months <> 12;
  select * into o from plus_orders where customer_id = auth.uid() and status in ('requested', 'claimed') order by created_at desc limit 1;
  if not found then
    insert into plus_orders(customer_id, months, amount_cents) values (auth.uid(), 12, public.setting_int('plus_year_cents', 9900)) returning * into o;
    update plus_orders set reference = 'PLUS-' || lpad(o.id::text, 4, '0') where id = o.id returning * into o;
  end if;
  return jsonb_build_object('id', o.id, 'reference', o.reference, 'amount', o.amount_cents, 'months', o.months, 'status', o.status, 'pay', public.pay_details());
end $$;

create or replace function public.plus_join()
returns void language plpgsql security definer set search_path = public as $$
declare price int := public.setting_int('plus_year_cents', 9900); took int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if public.is_plus(auth.uid()) then update profiles set plus_renew = true where id = auth.uid(); return; end if;
  if public.balance_of(auth.uid()) < price then raise exception 'Your credit doesn''t cover Plus. Get Plus by bank transfer instead.'; end if;
  took := public.balance_take(auth.uid(), price, 'plus', null, 'Plus, one year');
  update profiles set plus_until = now() + interval '1 year', plus_renew = true where id = auth.uid();
end $$;

create or replace function public.plus_renewals()
returns void language plpgsql security definer set search_path = public as $$
declare r record; price int := public.setting_int('plus_year_cents', 9900); took int;
begin
  for r in select id, plus_until from profiles where plus_renew and plus_until is not null and plus_until < now() + interval '1 day' loop
    if public.balance_of(r.id) >= price then
      took := public.balance_take(r.id, price, 'plus', null, 'Plus, one year');
      update profiles set plus_until = greatest(plus_until, now()) + interval '1 year' where id = r.id;
    else
      update profiles set plus_renew = false where id = r.id;
      perform public.notify(r.id, 'Plus has ended', 'Get Plus again any time in Payments.', '/payments', null, '{}'::jsonb);
    end if;
  end loop;
end $$;

create or replace function public.upsell_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'month', to_char(now() at time zone 'Australia/Brisbane', 'YYYY-MM'),
    'jobs_month', (select count(*) from jobs j where j.customer_id = auth.uid() and j.created_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane' and j.status not in ('awaiting_payment')),
    'fees_month_cents', (select coalesce(sum(f.amount_cents), 0) from customer_fees f where f.customer_id = auth.uid() and f.created_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'),
    'plus', public.is_plus(auth.uid()) or public.is_senior(auth.uid()),
    'plus_cents', public.setting_int('plus_cents', 825), 'plus_year_cents', public.setting_int('plus_year_cents', 9900), 'plus_jobs', public.setting_int('plus_upsell_jobs', 2),
    'work_month_cents', (select coalesce(sum(j.price_cents), 0) from jobs j where j.worker_id = auth.uid() and j.accepted_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane' and j.status <> 'cancelled'),
    'work_fees_month_cents', (select coalesce(sum(o.amount_cents), 0) from trade_orders o where o.worker_id = auth.uid() and o.kind = 'win' and o.status <> 'cancelled' and o.created_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'),
    'premium', public.is_premium(auth.uid()),
    'premium_cents', public.setting_int('premium_month_cents', 9700), 'premium_after_cents', public.setting_int('premium_upsell_cents', 48500),
    'owing_cents', public.provider_owing(auth.uid()), 'block_cents', public.setting_int('provider_block_owing_cents', 5000))
$$;
