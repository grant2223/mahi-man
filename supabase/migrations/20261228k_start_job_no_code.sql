-- No start code (Grant, 28 Dec): the worker taps Start job once they're there. Same checks as start_job_code
-- (their job, still accepted, late-arrival strike), arrival is recorded if "I'm here" wasn't tapped, and the customer is told.
create or replace function public.start_job_now(p_job uuid)
 returns text language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job and worker_id = auth.uid() for update;
  if not found or j.status <> 'accepted' then raise exception 'This job cannot be started'; end if;
  update jobs set status = 'in_progress', started_at = now(), arrived_at = coalesce(arrived_at, now()), on_way_at = coalesce(on_way_at, now()) where id = p_job;
  if j.eta_at is not null and coalesce(j.arrived_at, now()) > j.eta_at + make_interval(mins => public.setting_int('late_minutes', 15)) then
    insert into worker_drops(worker_id, job_id, kind, strike) values (j.worker_id, j.id, 'late_arrival', true);
  end if;
  perform public.notify(j.customer_id, format('%s has started', public.first_name(j.worker_id)), format('%s is there and has started the job.', public.first_name(j.worker_id)), '/job/' || j.id, null, jsonb_build_object('job', j.id));
  return 'ok';
end $function$;
revoke all on function public.start_job_now(uuid) from public, anon;
grant execute on function public.start_job_now(uuid) to authenticated;

-- "I'm here" no longer mentions a code.
create or replace function public.worker_arrived(p_job uuid, p_lat double precision default null, p_lng double precision default null)
 returns timestamp with time zone language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job and worker_id = auth.uid() and status = 'accepted' for update;
  if not found then raise exception 'This job is no longer yours'; end if;
  if j.arrived_at is null then
    update jobs set arrived_at = now(), arrived_lat = p_lat, arrived_lng = p_lng, on_way_at = coalesce(on_way_at, now()) where id = j.id returning * into j;
    perform public.notify(j.customer_id, format('%s is here', public.first_name(j.worker_id)), 'They''re at the door.', '/job/' || j.id, null, jsonb_build_object('job', j.id));
  end if;
  return j.arrived_at;
end $function$;
