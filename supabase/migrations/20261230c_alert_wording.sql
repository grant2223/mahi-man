-- Alert wording (30 Dec): no "booking fees" anywhere (there are none), a quote alert never shows "$" or "Can come ."
-- with nothing after it, and wrong alerts already sent (old fee notices, test alerts, broken quotes) are cleared.
create or replace function public.offers_push()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare j jobs; v_rating numeric; v_jobs bigint; v_ver boolean; w text := public.first_name(new.worker_id);
begin
  select * into j from jobs where id = new.job_id;
  if tg_op = 'INSERT' and new.status = 'pending' then
    if j.trade then
      perform public.notify(j.customer_id, w || ' sent a quote' || coalesce(', ' || public.money_txt(new.price_cents), ''),
        coalesce(nullif(concat_ws(' ', 'Can come ' || to_char(new.can_come_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') || '.', nullif(trim(new.included), '')), ''), 'Tap to see it.'),
        '/job/' || j.id, null, jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'New quote'));
      return null;
    end if;
    select public.rating_of(new.worker_id), (select count(*) from jobs x where x.worker_id = new.worker_id and x.status in ('finished','confirmed')),
           (select id_status = 'verified' from profiles where id = new.worker_id)
      into v_rating, v_jobs, v_ver;
    perform public.notify(j.customer_id,
      case when j.ask_price and new.price_cents is not null then format('%s sent their price, %s', w, public.price_words(new.price_unit, new.price_cents, new.price_cents))
           when j.asap then format('%s can be there at %s', w, to_char((now() + make_interval(mins => new.eta_minutes)) at time zone 'Australia/Brisbane', 'FMHH12:MI am'))
           else format('%s is free for your job', w) end,
      public.cap_first(concat_ws(', ', case when v_rating is not null then v_rating || ' rating' end,
                case when v_jobs = 0 then 'new to Mahi Man' else v_jobs || ' job' || case when v_jobs = 1 then '' else 's' end end,
                case when v_ver then 'ID verified' end)) || '.',
      '/job/' || j.id, 'OFFER', jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'Someone can help'));
  elsif tg_op = 'UPDATE' and new.status = 'lost' and old.status = 'pending' and j.status <> 'cancelled' and new.credit_back_at is null then
    perform public.notify(new.worker_id, 'Not this time', format('%s chose someone else. The next one''s yours.', public.first_name(j.customer_id)), '/work', null, jsonb_build_object('job', j.id));
  end if;
  return null;
end $function$;

create or replace function public.senior_plus_sync()
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  for r in select id from profiles
            where not senior_plus and id_status = 'verified' and birth_date is not null and birth_date <= (now() at time zone 'Australia/Brisbane')::date - interval '60 years'
            for update skip locked loop
    update profiles set senior_plus = true, plus_until = '2999-12-31'::timestamptz, plus_renew = false where id = r.id;
    perform public.notify(r.id, 'You''re on Plus',
      'Good news: people 60 and over get Plus at no cost. It''s already on.',
      '/plus', null, jsonb_build_object('email', 'Good news'));
  end loop;
end $function$;

do $$ begin
  execute replace(pg_get_functiondef('public.business_add_staff(text)'::regprocedure), ' Jobs you post have no booking fees.', '');
end $$;

delete from public.alerts where body like '%Mahi Man fee is%' or title in ('Fee still owing', 'No booking fees for you') or title like 'Test:%'
  or title ~ ' sent a quote, \$$' or body = 'Can come .';
