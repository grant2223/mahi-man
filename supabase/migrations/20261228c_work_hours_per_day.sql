-- Work hours, per day: each day a worker works has its own online and offline time (Grant, 28 Dec).
-- worker_hours keeps whether hours are on and the day we last put them online; worker_hour_days holds the times.

create table if not exists public.worker_hour_days (
  worker_id uuid not null references public.workers(id) on delete cascade,
  day smallint not null check (day between 1 and 7),          -- 1 Monday to 7 Sunday
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  primary key (worker_id, day),
  check (end_min > start_min)
);
alter table public.worker_hour_days enable row level security;

-- Carry over anyone's existing single set of hours to each of their days.
insert into public.worker_hour_days (worker_id, day, start_min, end_min)
select h.worker_id, d, h.start_min, h.end_min from public.worker_hours h, unnest(h.days) d
on conflict do nothing;

-- The old single-set columns (days, start_min, end_min) stay on worker_hours unused; nothing reads them now.
-- The old set_work_hours(int[], int, int, boolean) stays, but signed-in users can no longer call it.
revoke all on function public.set_work_hours(int[], int, int, boolean) from authenticated;

create or replace function public.my_work_hours() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('on', h."on", 'days', coalesce((
    select jsonb_agg(jsonb_build_object('day', d.day, 'start_min', d.start_min, 'end_min', d.end_min) order by d.day)
    from worker_hour_days d where d.worker_id = h.worker_id), '[]'::jsonb))
  from worker_hours h where h.worker_id = auth.uid();
$$;

-- p_days: [{"day":1,"start_min":480,"end_min":1020}, …], one per day they work.
create or replace function public.set_work_hours(p_days jsonb, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare plus boolean; x jsonb;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Only workers have work hours.'; end if;
  select coalesce(plus_until > now(), false) or coalesce(is_test, false) into plus from profiles where id = auth.uid();
  if p_on and not plus then raise exception 'Work hours come with Plus.'; end if;
  if p_on and coalesce(jsonb_array_length(p_days), 0) = 0 then raise exception 'Pick at least one day.'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if (x->>'day')::int not between 1 and 7 then raise exception 'Pick a day of the week.'; end if;
    if (x->>'end_min')::int <= (x->>'start_min')::int then raise exception 'Pick a finish time after the start time.'; end if;
  end loop;
  insert into worker_hours (worker_id, "on", updated_at) values (auth.uid(), p_on, now())
  on conflict (worker_id) do update set "on" = excluded."on", updated_at = now(),
    -- New hours that have already started today go live at the next run, not tomorrow.
    last_on_day = case when excluded."on" then null else worker_hours.last_on_day end;
  delete from worker_hour_days where worker_id = auth.uid();
  insert into worker_hour_days (worker_id, day, start_min, end_min)
  select auth.uid(), (e.v->>'day')::smallint, (e.v->>'start_min')::int, (e.v->>'end_min')::int
  from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) e(v)
  on conflict (worker_id, day) do update set start_min = excluded.start_min, end_min = excluded.end_min;
  if not p_on then update workers set online_by_hours = false where id = auth.uid(); end if;
end $$;
revoke all on function public.set_work_hours(jsonb, boolean) from public, anon;
grant execute on function public.set_work_hours(jsonb, boolean) to authenticated;

create or replace function public.run_work_hours() returns int
language plpgsql security definer set search_path = public as $$
declare
  t timestamp := now() at time zone 'Australia/Brisbane';
  today date := t::date;
  dow int := extract(isodow from t)::int;
  m int := extract(hour from t)::int * 60 + extract(minute from t)::int;
  r record; n int := 0; owed int;
begin
  -- Hours ended (or turned off, or Plus ran out): take offline whoever the hours put online.
  for r in
    select w.id from workers w
    left join worker_hours h on h.worker_id = w.id
    left join worker_hour_days d on d.worker_id = w.id and d.day = dow
    left join profiles p on p.id = w.id
    where w.online and w.online_by_hours
      and (h.worker_id is null or not h."on" or d.worker_id is null or m < d.start_min or m >= d.end_min
           or not (coalesce(p.plus_until > now(), false) or coalesce(p.is_test, false)))
  loop
    update workers set online = false, online_by_hours = false where id = r.id;
    perform public.notify(r.id, 'You''re offline', 'Your work hours have ended. See you next time.', '/work', null, '{}'::jsonb);
    n := n + 1;
  end loop;

  -- Today's hours started and not yet put online today: go online, if nothing stops them.
  for r in
    select w.id, d.end_min from worker_hours h join worker_hour_days d on d.worker_id = h.worker_id and d.day = dow
    join workers w on w.id = h.worker_id join profiles p on p.id = w.id
    where h."on" and m >= d.start_min and m < d.end_min
      and (h.last_on_day is null or h.last_on_day < today)
      and (coalesce(p.plus_until > now(), false) or coalesce(p.is_test, false))
  loop
    update worker_hours set last_on_day = today where worker_id = r.id;
    perform 1 from workers w where w.id = r.id and not w.online and w.approved and not w.suspended
      and not coalesce(w.needs_review, false) and not coalesce(w.offline_until > now(), false);
    if not found then continue; end if;
    if public.payments_live() then
      select coalesce(sum(amount_cents), 0) into owed from fees_owed where payer_id = r.id and payee_id is null and status = 'open';
      if owed > 0 then continue; end if;
    end if;
    update workers set online = true, online_by_hours = true where id = r.id;
    perform public.notify(r.id, 'You''re online', format('Your work hours have started. You''ll go offline at %s.',
      case when r.end_min >= 1440 then 'midnight' else to_char(make_time(r.end_min / 60, r.end_min % 60, 0), 'FMHH12:MI am') end), '/work', null, '{}'::jsonb);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.run_work_hours() from public, anon, authenticated;
