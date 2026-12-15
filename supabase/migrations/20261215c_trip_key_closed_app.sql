-- Trip location keeps flowing when the worker closes the app (15 Dec).
-- The phone's native code sends the location itself, with a key that only works for this one trip:
-- it can move this worker's dot on this job while the job is accepted, and nothing else. It dies when the trip ends.

create table if not exists public.trip_keys (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  worker_id uuid not null,
  key text not null unique,
  created_at timestamptz not null default now()
);
alter table public.trip_keys enable row level security; -- no policies: only the functions below touch it

-- The same work share_location did, for a given worker.
create or replace function public.share_location_as(p_worker uuid, p_job uuid, p_lat double precision, p_lng double precision, p_heading real, p_accuracy real)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare j jobs; v_new boolean;
begin
  select * into j from jobs where id = p_job;
  if not found or j.worker_id is distinct from p_worker or j.status <> 'accepted' then
    delete from trips where job_id = p_job and worker_id = p_worker;
    delete from trip_keys where job_id = p_job;
    return false;
  end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Bad location'; end if;
  v_new := not exists (select 1 from trips where job_id = p_job);
  insert into trips(job_id, worker_id, lat, lng, heading, accuracy) values (p_job, p_worker, p_lat, p_lng, p_heading, p_accuracy)
  on conflict (job_id) do update set lat = excluded.lat, lng = excluded.lng, heading = excluded.heading, accuracy = excluded.accuracy, updated_at = now();
  if j.on_way_at is null then
    update jobs set on_way_at = now(), on_way_lat = p_lat, on_way_lng = p_lng where id = p_job;
  end if;
  if v_new then
    perform public.notify(j.customer_id, format('%s is on the way', public.first_name(j.worker_id)), 'Watch them on the map.', '/job/' || j.id, null, jsonb_build_object('job', j.id, 'email', 'On the way'));
  end if;
  return true;
end $function$;
revoke all on function public.share_location_as(uuid, uuid, double precision, double precision, real, real) from public, anon, authenticated;

create or replace function public.share_location(p_job uuid, p_lat double precision, p_lng double precision, p_heading real default null, p_accuracy real default null)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then return false; end if;
  return public.share_location_as(auth.uid(), p_job, p_lat, p_lng, p_heading, p_accuracy);
end $function$;

-- A fresh key for this trip, for the worker on an accepted job.
create or replace function public.trip_key(p_job uuid)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from jobs where id = p_job and worker_id = auth.uid() and status = 'accepted') then raise exception 'This job isn''t yours to travel to'; end if;
  insert into trip_keys(job_id, worker_id, key) values (p_job, auth.uid(), v)
  on conflict (job_id) do update set worker_id = excluded.worker_id, key = excluded.key, created_at = now();
  return v;
end $function$;
revoke all on function public.trip_key(uuid) from public, anon;
grant execute on function public.trip_key(uuid) to authenticated;

-- Sent by the phone itself, signed in or not. Keys last 12 hours at most.
create or replace function public.share_location_key(p_key text, p_lat double precision, p_lng double precision, p_heading real default null, p_accuracy real default null)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare k trip_keys;
begin
  select * into k from trip_keys where key = p_key;
  if not found then return false; end if;
  if k.created_at < now() - interval '12 hours' then
    delete from trip_keys where job_id = k.job_id;
    delete from trips where job_id = k.job_id and worker_id = k.worker_id;
    return false;
  end if;
  return public.share_location_as(k.worker_id, k.job_id, p_lat, p_lng, p_heading, p_accuracy);
end $function$;
revoke all on function public.share_location_key(text, double precision, double precision, real, real) from public;
grant execute on function public.share_location_key(text, double precision, double precision, real, real) to anon, authenticated;

create or replace function public.stop_sharing(p_job uuid)
returns void language sql security definer set search_path to 'public' as $function$
  delete from trips where job_id = p_job and worker_id = auth.uid();
  delete from trip_keys where job_id = p_job and worker_id = auth.uid();
$function$;
