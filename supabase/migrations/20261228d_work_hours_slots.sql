-- Work hours, more than one slot a day (Grant, 28 Dec): e.g. 5 am to 9 am, then 6 pm to 10 pm.
-- worker_hour_slots replaces worker_hour_days (left in place, unused). Up to 3 slots a day, never overlapping.
-- last_on_at: when the hours last put them online. A manual Offline sticks until their next slot starts.

create table if not exists public.worker_hour_slots (
  worker_id uuid not null references public.workers(id) on delete cascade,
  day smallint not null check (day between 1 and 7),          -- 1 Monday to 7 Sunday
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  primary key (worker_id, day, start_min),
  check (end_min > start_min)
);
alter table public.worker_hour_slots enable row level security;

insert into public.worker_hour_slots (worker_id, day, start_min, end_min)
select worker_id, day, start_min, end_min from public.worker_hour_days on conflict do nothing;

alter table public.worker_hours add column if not exists last_on_at timestamptz;

create or replace function public.my_work_hours() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('on', h."on", 'days', coalesce((
    select jsonb_agg(jsonb_build_object('day', s.day, 'start_min', s.start_min, 'end_min', s.end_min) order by s.day, s.start_min)
    from worker_hour_slots s where s.worker_id = h.worker_id), '[]'::jsonb))
  from worker_hours h where h.worker_id = auth.uid();
$$;

-- p_days: [{"day":1,"start_min":300,"end_min":540}, {"day":1,"start_min":1080,"end_min":1320}, …]
create or replace function public.set_work_hours(p_days jsonb, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare plus boolean; e jsonb;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Only workers have work hours.'; end if;
  select coalesce(plus_until > now(), false) or coalesce(is_test, false) into plus from profiles where id = auth.uid();
  if p_on and not plus then raise exception 'Work hours come with Plus.'; end if;
  if p_on and coalesce(jsonb_array_length(p_days), 0) = 0 then raise exception 'Pick at least one day.'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if (e->>'day')::int not between 1 and 7 then raise exception 'Pick a day of the week.'; end if;
    if (e->>'end_min')::int <= (e->>'start_min')::int then raise exception 'Pick a finish time after the start time.'; end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) a(v), jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) b(v)
             where a.v <> b.v and a.v->>'day' = b.v->>'day'
               and (a.v->>'start_min')::int < (b.v->>'end_min')::int and (b.v->>'start_min')::int < (a.v->>'end_min')::int) then
    raise exception 'Two of your times overlap on the same day.';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) a(v) group by a.v->>'day' having count(*) > 3) then
    raise exception 'Up to 3 times a day.';
  end if;
  insert into worker_hours (worker_id, "on", updated_at) values (auth.uid(), p_on, now())
  on conflict (worker_id) do update set "on" = excluded."on", updated_at = now(),
    -- New hours that have already started go live at the next run.
    last_on_at = case when excluded."on" then null else worker_hours.last_on_at end;
  delete from worker_hour_slots where worker_id = auth.uid();
  insert into worker_hour_slots (worker_id, day, start_min, end_min)
  select auth.uid(), (a.v->>'day')::smallint, (a.v->>'start_min')::int, (a.v->>'end_min')::int
  from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) a(v)
  on conflict (worker_id, day, start_min) do update set end_min = excluded.end_min;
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
  -- Outside every slot (or turned off, or Plus ran out): take offline whoever the hours put online.
  for r in
    select w.id from workers w
    left join worker_hours h on h.worker_id = w.id
    left join profiles p on p.id = w.id
    where w.online and w.online_by_hours
      and (h.worker_id is null or not h."on"
           or not exists (select 1 from worker_hour_slots s where s.worker_id = w.id and s.day = dow and m >= s.start_min and m < s.end_min)
           or not (coalesce(p.plus_until > now(), false) or coalesce(p.is_test, false)))
  loop
    update workers set online = false, online_by_hours = false where id = r.id;
    perform public.notify(r.id, 'You''re offline', 'Your work hours have ended. See you next time.', '/work', null, '{}'::jsonb);
    n := n + 1;
  end loop;

  -- A slot has started and the hours haven't put them online since it started: go online, if nothing stops them.
  for r in
    select w.id, s.end_min, (today + make_interval(mins => s.start_min)) at time zone 'Australia/Brisbane' as slot_at
    from worker_hours h join worker_hour_slots s on s.worker_id = h.worker_id and s.day = dow
    join workers w on w.id = h.worker_id join profiles p on p.id = w.id
    where h."on" and m >= s.start_min and m < s.end_min
      and (h.last_on_at is null or h.last_on_at < (today + make_interval(mins => s.start_min)) at time zone 'Australia/Brisbane')
      and (coalesce(p.plus_until > now(), false) or coalesce(p.is_test, false))
  loop
    update worker_hours set last_on_at = now() where worker_id = r.id;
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
