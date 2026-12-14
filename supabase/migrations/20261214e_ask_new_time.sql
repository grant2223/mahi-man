-- A customer asks to move a booked job to another time. The worker says yes (the job moves) or can't make it (it stays).
-- Only the job's customer can ask, only its worker can answer, and only while it's booked and the worker hasn't set off.
-- Same time rule as posting (job_edit): an hour to 5 days ahead. No money or cancellation rule changes here.
alter table public.jobs add column if not exists asked_at_time timestamptz;  -- the time the customer asked for
alter table public.jobs add column if not exists asked_at timestamptz;       -- when they asked

-- Ask (p_at) or take the ask back (p_at null).
create or replace function public.job_ask_time(p_job uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare j jobs; v_when text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.customer_id is distinct from auth.uid() then raise exception 'That job is not yours to change'; end if;
  if j.status <> 'accepted' or j.worker_id is null then raise exception 'Only a booked job can move to a new time'; end if;
  if j.on_way_at is not null or j.arrived_at is not null then raise exception 'Your worker is already on the way. Message them instead.'; end if;

  if p_at is null then
    if j.asked_at_time is null then return; end if;
    update jobs set asked_at_time = null, asked_at = null where id = p_job;
    perform public.notify(j.worker_id, format('%s kept the original time', public.first_name(j.customer_id)),
      format('%s stays at %s.', coalesce(j.title, 'The job'),
        to_char(coalesce(j.eta_at, j.start_at) at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am')),
      '/work', null, jsonb_build_object('job', j.id));
    return;
  end if;

  if p_at < now() + interval '55 minutes' or p_at > now() + interval '6 days' then raise exception 'Pick a time from an hour to 5 days ahead'; end if;
  if not j.asap and p_at = j.start_at then raise exception 'That is already the time'; end if;
  update jobs set asked_at_time = p_at, asked_at = now() where id = p_job;
  v_when := to_char(p_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am');
  perform public.notify(j.worker_id, format('%s asked to move the job to %s', public.first_name(j.customer_id), v_when),
    format('%s. Accept the new time, or tell them you can''t make it.', coalesce(j.title, 'Your job')),
    '/work', null, jsonb_build_object('job', j.id, 'email', 'New time asked'));
end $function$;

-- The worker answers: true moves the job, false keeps the old time.
create or replace function public.job_answer_time(p_job uuid, p_ok boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare j jobs; v_new text; v_old text; w text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.worker_id is distinct from auth.uid() then raise exception 'This job is no longer yours'; end if;
  if j.status <> 'accepted' then raise exception 'This job can no longer move'; end if;
  if j.on_way_at is not null or j.arrived_at is not null then raise exception 'You''re already on the way. Message the customer instead.'; end if;
  if j.asked_at_time is null then raise exception 'There is no new time to answer'; end if;
  w := public.first_name(j.worker_id);
  v_new := to_char(j.asked_at_time at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am');
  v_old := case when j.asap then to_char(coalesce(j.eta_at, j.start_at) at time zone 'Australia/Brisbane', 'FMHH12:MI am')
                else to_char(j.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end;

  if coalesce(p_ok, false) then
    if j.asked_at_time < now() + interval '15 minutes' or j.asked_at_time > now() + interval '6 days' then raise exception 'That time has passed. Tap Can''t make it and message the customer.'; end if;
    -- The new time is agreed by both, so it also settles any running-late change and the day-before check.
    update jobs set start_at = j.asked_at_time, asap = false, eta_at = j.asked_at_time,
           eta_ok_at = case when eta_changed_at is not null then coalesce(eta_ok_at, now()) else eta_ok_at end,
           confirm_asked_at = coalesce(confirm_asked_at, now()), day_confirmed_at = coalesce(day_confirmed_at, now()),
           asked_at_time = null, asked_at = null
     where id = p_job;
    perform public.notify(j.customer_id, format('%s OK''d the new time', w),
      format('Your job now starts %s.', v_new), '/job/' || j.id, null, jsonb_build_object('job', j.id, 'email', 'New time agreed'));
  else
    update jobs set asked_at_time = null, asked_at = null where id = p_job;
    perform public.notify(j.customer_id, format('%s can''t make %s', w, v_new),
      format('Your job stays at %s.', v_old), '/job/' || j.id, null, jsonb_build_object('job', j.id, 'email', 'New time'));
  end if;
end $function$;

revoke all on function public.job_ask_time(uuid, timestamptz) from public, anon;
grant execute on function public.job_ask_time(uuid, timestamptz) to authenticated;
revoke all on function public.job_answer_time(uuid, boolean) from public, anon;
grant execute on function public.job_answer_time(uuid, boolean) to authenticated;

-- An ask never outlives the booking it was made on: a new worker, a start, a cancel or the worker setting off clears it.
create or replace function public.jobs_clear_time_ask()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.asked_at_time is not null and (new.status <> 'accepted' or new.worker_id is distinct from old.worker_id
     or new.on_way_at is not null or new.arrived_at is not null) then
    new.asked_at_time := null; new.asked_at := null;
  end if;
  return new;
end $function$;

drop trigger if exists jobs_clear_time_ask on public.jobs;
create trigger jobs_clear_time_ask before update on public.jobs
  for each row when (old.asked_at_time is not null) execute function public.jobs_clear_time_ask();
