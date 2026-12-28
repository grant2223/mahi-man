-- Work hours (Plus): a worker picks the days and the hours they work. When their hours start we put them online,
-- when they end we take them offline, and we tell them both times. One set of hours for the days they pick.
-- Times are Cairns time (Australia/Brisbane), the same zone as the rest of the app.

create table if not exists public.worker_hours (
  worker_id uuid primary key references public.workers(id) on delete cascade,
  days smallint[] not null default '{1,2,3,4,5}',          -- 1 Monday to 7 Sunday
  start_min int not null default 480 check (start_min between 0 and 1439),
  end_min int not null default 1020 check (end_min between 1 and 1440),
  "on" boolean not null default false,
  last_on_day date,                                         -- the day we last put them online, so a manual Offline sticks for the rest of the day
  updated_at timestamptz not null default now(),
  check (end_min > start_min)
);
alter table public.worker_hours enable row level security;

-- Whether the hours, not the worker, put them online: only then do the hours take them offline at the end.
alter table public.workers add column if not exists online_by_hours boolean not null default false;

create or replace function public.my_work_hours() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('days', days, 'start_min', start_min, 'end_min', end_min, 'on', "on")
  from worker_hours where worker_id = auth.uid();
$$;

create or replace function public.set_work_hours(p_days int[], p_start int, p_end int, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare plus boolean;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Only workers have work hours.'; end if;
  select coalesce(plus_until > now(), false) or coalesce(is_test, false) into plus from profiles where id = auth.uid();
  if p_on and not plus then raise exception 'Work hours come with Plus.'; end if;
  if p_on and coalesce(array_length(p_days, 1), 0) = 0 then raise exception 'Pick at least one day.'; end if;
  if p_on and p_end <= p_start then raise exception 'Pick a finish time after the start time.'; end if;
  insert into worker_hours (worker_id, days, start_min, end_min, "on", updated_at)
  values (auth.uid(), coalesce(p_days, '{}')::smallint[], p_start, p_end, p_on, now())
  on conflict (worker_id) do update set days = excluded.days, start_min = excluded.start_min, end_min = excluded.end_min,
    "on" = excluded."on", updated_at = now(),
    -- New hours that have already started today go live at the next run, not tomorrow.
    last_on_day = case when excluded."on" then null else worker_hours.last_on_day end;
  if not p_on then update workers set online_by_hours = false where id = auth.uid(); end if;
end $$;
revoke all on function public.set_work_hours(int[], int, int, boolean) from public, anon;
grant execute on function public.set_work_hours(int[], int, int, boolean) to authenticated;
revoke all on function public.my_work_hours() from public, anon;
grant execute on function public.my_work_hours() to authenticated;

-- Going online or offline by hand takes over from the hours until the next time they start.
create or replace function public.set_online(p_online boolean) returns void
language plpgsql security definer set search_path = public as $$
declare w workers; owed int;
begin
  select * into w from workers where id = auth.uid();
  if p_online and not (w.approved and not w.suspended) then raise exception 'Finish your sign-up first'; end if;
  if p_online and w.needs_review then raise exception 'Your account is being reviewed. We''ll be in touch within a day.'; end if;
  if p_online and w.offline_until > now() then
    raise exception 'You''re offline until % after 3 strikes. See Profile, Work, Reliability.', to_char(w.offline_until at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am');
  end if;
  if p_online and public.payments_live() then
    select coalesce(sum(amount_cents), 0) into owed from fees_owed where payer_id = auth.uid() and payee_id is null and status = 'open';
    if owed > 0 then raise exception 'Pay the % you owe to go online. See Profile, Work, Reliability.', '$' || (owed / 100)::text; end if;
  end if;
  update workers set online = p_online, online_by_hours = false where id = auth.uid();
end $$;

-- Every 5 minutes: start and end everyone's hours. Only Plus members (and test accounts) who can go online.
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
    select w.id, h.end_min from workers w left join worker_hours h on h.worker_id = w.id
    left join profiles p on p.id = w.id
    where w.online and w.online_by_hours
      and (h.worker_id is null or not h."on" or not (dow = any(h.days)) or m < h.start_min or m >= h.end_min
           or not (coalesce(p.plus_until > now(), false) or coalesce(p.is_test, false)))
  loop
    update workers set online = false, online_by_hours = false where id = r.id;
    perform public.notify(r.id, 'You''re offline', 'Your work hours have ended. See you next time.', '/work', null, '{}'::jsonb);
    n := n + 1;
  end loop;

  -- Hours started and not yet put online today: go online, if nothing stops them.
  for r in
    select w.id, h.end_min from worker_hours h join workers w on w.id = h.worker_id join profiles p on p.id = w.id
    where h."on" and dow = any(h.days) and m >= h.start_min and m < h.end_min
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

select cron.schedule('work-hours', '*/5 * * * *', 'select public.run_work_hours()');
