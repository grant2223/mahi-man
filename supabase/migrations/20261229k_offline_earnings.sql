-- Offline screen: what the worker earned this week and this month (Grant, 29 Dec: "your last job paid $50" means nothing).
create or replace function public.worker_offline_summary()
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  with w as (select * from workers where id = auth.uid()),
  near as (
    select j.*, coalesce(j.title, jt.name) as jname, s.name as sub
    from w join jobs j on j.customer_id <> w.id and w.base_suburb_id is not null
      and km_between(w.base_suburb_id, j.suburb_id) <= w.radius_km
    join job_types jt on jt.id = j.job_type_id
    join suburbs s on s.id = j.suburb_id
    where j.status not in ('awaiting_payment')
  ),
  today as (
    select n.* from near n, w
    where (n.created_at at time zone 'Australia/Brisbane')::date = (now() at time zone 'Australia/Brisbane')::date
      and n.status <> 'cancelled' and coalesce(n.worker_id, '00000000-0000-0000-0000-000000000000') <> w.id
      and not exists (select 1 from job_offers o where o.job_id = n.id and o.worker_id = w.id)
      and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = n.job_type_id
                  where t.worker_id = w.id and a.category_id = b.category_id)
  ),
  hist as (select (created_at at time zone 'Australia/Brisbane') as t from near where created_at > now() - interval '56 days' and status <> 'cancelled'),
  paid as (
    select j.price_cents + coalesce(j.extra_cents, 0) as c, (coalesce(j.confirmed_at, j.created_at) at time zone 'Australia/Brisbane') as t
    from jobs j, w where j.worker_id = w.id and j.status = 'confirmed'
  )
  select jsonb_build_object(
    'missed_count', (select count(*) from today),
    'missed_cents', (select coalesce(sum(price_cents), 0) from today),
    'missed', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('id', id, 'name', jname, 'suburb', sub, 'pay_cents', price_cents, 'at', created_at,
          'cover_path', (select path from job_media m where m.job_id = today.id and m.kind = 'photo' order by sort limit 1)) x
        from today order by created_at desc limit 10) q), '[]'::jsonb),
    'days', (select jsonb_agg(coalesce((select count(*) from hist where extract(isodow from t) = d), 0) order by d) from generate_series(1, 7) d),
    'busy_day', (select extract(isodow from t)::int from hist group by 1 order by count(*) desc, 1 limit 1),
    'busy_part', (select case when extract(hour from t) < 12 then 'morning' when extract(hour from t) < 17 then 'afternoon' else 'evening' end
                  from hist group by 1 order by count(*) desc limit 1),
    'last_paid_cents', (select j.price_cents + j.extra_cents from jobs j, w where j.worker_id = w.id and j.status = 'confirmed' order by j.confirmed_at desc nulls last limit 1),
    'week_cents', (select coalesce(sum(c), 0) from paid where t >= date_trunc('week', now() at time zone 'Australia/Brisbane')),
    'week_jobs', (select count(*) from paid where t >= date_trunc('week', now() at time zone 'Australia/Brisbane')),
    'month_cents', (select coalesce(sum(c), 0) from paid where t >= date_trunc('month', now() at time zone 'Australia/Brisbane')),
    'month_jobs', (select count(*) from paid where t >= date_trunc('month', now() at time zone 'Australia/Brisbane')),
    'alarm_at', (select a.at from worker_alarms a, w where a.worker_id = w.id and a.sent_at is null and a.at > now())
  )
$function$;
