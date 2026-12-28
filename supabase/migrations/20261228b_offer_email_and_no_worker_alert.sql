-- 1. A customer with no push on their phone heard nothing when a worker offered. Offers now carry an email
--    eyebrow, so notify() emails them when they have no push token (the same fallback other alerts use).
-- Offers no longer run out after 15 minutes (20261228e), so the push stops saying so.
-- 2. "Workers alerted" told the customer every worker in range had their job even when no worker could take it.
--    Now it's only sent when someone can, and when nobody can, the admins are told so they can find someone.

create or replace function public.offers_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jobs; v_rating numeric; v_jobs bigint; v_ver boolean; w text := public.first_name(new.worker_id);
begin
  select * into j from jobs where id = new.job_id;
  if tg_op = 'INSERT' and new.status = 'pending' then
    if j.trade then
      perform public.notify(j.customer_id, format('%s sent a quote, $%s', w, new.price_cents / 100),
        format('Can come %s.', to_char(new.can_come_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am')) || coalesce(' ' || new.included, ''),
        '/job/' || j.id, null, jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'New quote'));
      return null;
    end if;
    select public.rating_of(new.worker_id), (select count(*) from jobs x where x.worker_id = new.worker_id and x.status in ('finished','confirmed')),
           (select id_status = 'verified' from profiles where id = new.worker_id)
      into v_rating, v_jobs, v_ver;
    perform public.notify(j.customer_id,
      case when j.asap then format('%s can be there at %s', w, to_char((now() + make_interval(mins => new.eta_minutes)) at time zone 'Australia/Brisbane', 'FMHH12:MI am'))
           else format('%s is free for your job', w) end,
      public.cap_first(concat_ws(', ', case when v_rating is not null then v_rating || ' rating' end,
                case when v_jobs = 0 then 'new to Mahi Man' else v_jobs || ' job' || case when v_jobs = 1 then '' else 's' end end,
                case when v_ver then 'ID verified' end)) || '.',
      '/job/' || j.id, 'OFFER', jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'Someone can help'));
  elsif tg_op = 'UPDATE' and new.status = 'lost' and old.status = 'pending' and j.status <> 'cancelled' and new.credit_back_at is null then
    perform public.notify(new.worker_id, 'Not this time', format('%s chose someone else. The next one''s yours.', public.first_name(j.customer_id)), '/work', null, jsonb_build_object('job', j.id));
  end if;
  return null;
end $$;

create or replace function public.widen_searches() returns void
language plpgsql security definer set search_path = public as $$
declare j jobs; n int; a record;
begin
  for j in select * from jobs where status = 'searching' and not widened_notified
             and searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
             and not exists (select 1 from job_offers o where o.job_id = jobs.id and o.status = 'pending' and o.expires_at > now())
           for update skip locked loop
    update jobs set widened_notified = true where id = j.id returning * into j;
    perform public.notify_new_job(j);
    select count(*) into n from workers w where public.worker_eligible(w, j);
    if n > 0 then
      perform public.notify(j.customer_id, 'Workers alerted', 'Nobody had offered yet, so every worker in range, near and further out, has been sent your job.', '/job/' || j.id, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
    elsif not public.is_test(j.customer_id) then
      for a in select id from profiles where is_admin loop
        perform public.notify(a.id, 'No worker can take a job',
          format('%s in %s. Nobody does this kind of work nearby yet.', coalesce(j.title, 'A job'), (select name from suburbs where id = j.suburb_id)),
          '/admin', null, jsonb_build_object('job', j.id, 'email', 'Needs a worker'));
      end loop;
    end if;
  end loop;
end $$;
