-- Pickup and delivery jobs (Grant, 26 Dec 2026), like Uber: the job's address is where the worker picks up, and
-- drop_address is where they take it. The worker is on the map the whole way: to the pickup (status accepted), then
-- from "Picked up" to "Delivered" (status in_progress). At each end the customer is there, or someone else is: that
-- person gets their own live link (no app needed), which the customer texts them from their own phone.

alter table jobs add column if not exists drop_address text;
alter table jobs add column if not exists drop_suburb_id integer references suburbs(id);
alter table jobs add column if not exists picked_up_at timestamptz;
alter table jobs add column if not exists delivered_at timestamptz;

-- Who's at each end when it isn't the customer, and the key to their live link.
create table if not exists job_ends (
  job_id uuid not null references jobs(id) on delete cascade,
  stop text not null check (stop in ('pickup', 'drop')),
  name text not null,
  phone text not null,
  link_key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  primary key (job_id, stop)
);
alter table job_ends enable row level security;
drop policy if exists job_ends_read on job_ends;
create policy job_ends_read on job_ends for select using (
  exists (select 1 from jobs j where j.id = job_id and (j.customer_id = auth.uid() or (j.worker_id = auth.uid() and j.status in ('accepted', 'in_progress', 'finished'))))
  or public.is_admin());

-- Is this a pickup and delivery job?
create or replace function public.is_delivery(j jobs)
 returns boolean language sql immutable
as $f$ select j.drop_address is not null $f$;

-- The customer sets the drop-off and who's at each end, straight after posting (before anyone takes the job).
create or replace function public.set_delivery(p_job uuid, p_drop_address text, p_drop_suburb integer,
  p_pickup_name text default null, p_pickup_phone text default null, p_drop_name text default null, p_drop_phone text default null)
 returns void language plpgsql security definer set search_path to 'public'
as $f$
declare j jobs;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found then raise exception 'This job isn''t yours'; end if;
  if j.worker_id is not null or j.status not in ('awaiting_payment', 'searching') then raise exception 'The drop-off can''t be changed once someone has the job'; end if;
  if coalesce(trim(p_drop_address), '') = '' or p_drop_suburb is null then raise exception 'Add the drop-off address and suburb'; end if;
  update jobs set drop_address = trim(p_drop_address), drop_suburb_id = p_drop_suburb where id = p_job;
  delete from job_ends where job_id = p_job;
  if coalesce(trim(p_pickup_name), '') <> '' and coalesce(trim(p_pickup_phone), '') <> '' then
    insert into job_ends(job_id, stop, name, phone) values (p_job, 'pickup', trim(p_pickup_name), trim(p_pickup_phone));
  end if;
  if coalesce(trim(p_drop_name), '') <> '' and coalesce(trim(p_drop_phone), '') <> '' then
    insert into job_ends(job_id, stop, name, phone) values (p_job, 'drop', trim(p_drop_name), trim(p_drop_phone));
  end if;
end $f$;
revoke execute on function public.set_delivery(uuid, text, integer, text, text, text, text) from public, anon;
grant execute on function public.set_delivery(uuid, text, integer, text, text, text, text) to authenticated;

-- The worker shares their location to the pickup and then on to the drop-off.
create or replace function public.share_location_as(p_worker uuid, p_job uuid, p_lat double precision, p_lng double precision, p_heading real, p_accuracy real)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs; v_new boolean;
begin
  select * into j from jobs where id = p_job;
  if not found or j.worker_id is distinct from p_worker
     or not (j.status = 'accepted' or (j.status = 'in_progress' and public.is_delivery(j) and j.delivered_at is null)) then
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
  if v_new and j.status = 'accepted' then
    perform public.notify(j.customer_id, format('%s is on the way', public.first_name(j.worker_id)),
      case when exists (select 1 from job_ends e where e.job_id = j.id) then 'Watch them on the map, and text the live map to the person at the other end.' else 'Watch them on the map.' end,
      '/job/' || j.id, null, jsonb_build_object('job', j.id, 'email', 'On the way'));
  end if;
  return true;
end $function$;

create or replace function public.trip_key(p_job uuid)
 returns text language plpgsql security definer set search_path to 'public'
as $function$
declare v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from jobs j where j.id = p_job and j.worker_id = auth.uid()
      and (j.status = 'accepted' or (j.status = 'in_progress' and public.is_delivery(j) and j.delivered_at is null))) then
    raise exception 'This job isn''t yours to travel to';
  end if;
  insert into trip_keys(job_id, worker_id, key) values (p_job, auth.uid(), v)
  on conflict (job_id) do update set worker_id = excluded.worker_id, key = excluded.key, created_at = now();
  return v;
end $function$;

create or replace function public.job_location(p_job uuid)
 returns table(lat double precision, lng double precision, heading real, updated_at timestamptz, started_at timestamptz)
 language sql stable security definer set search_path to 'public'
as $function$
  select t.lat, t.lng, t.heading, t.updated_at, t.started_at from trips t join jobs j on j.id = t.job_id
  where t.job_id = p_job and (j.status = 'accepted' or (j.status = 'in_progress' and public.is_delivery(j)))
    and (j.customer_id = auth.uid() or j.worker_id = auth.uid() or public.is_admin())
$function$;

-- Picked up: with a photo of the item (a 'before' photo), the job starts. No start code, since the customer may not be at
-- the pickup. The worker stays on the map for the drive to the drop-off.
create or replace function public.picked_up(p_job uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $f$
declare j jobs;
begin
  select * into j from jobs where id = p_job and worker_id = auth.uid() for update;
  if not found or j.status <> 'accepted' or not public.is_delivery(j) then raise exception 'This job can''t be picked up'; end if;
  if not exists (select 1 from job_photos where job_id = p_job and kind = 'before') then raise exception 'Take a photo of it first'; end if;
  update jobs set status = 'in_progress', started_at = now(), picked_up_at = now() where id = p_job;
  if j.eta_at is not null and coalesce(j.arrived_at, now()) > j.eta_at + make_interval(mins => public.setting_int('late_minutes', 15)) then
    insert into worker_drops(worker_id, job_id, kind, strike) values (j.worker_id, j.id, 'late_arrival', true);
  end if;
  perform public.notify(j.customer_id, format('%s has picked it up', public.first_name(j.worker_id)), 'On the way to the drop-off now. Watch on the map.',
    '/job/' || j.id, null, jsonb_build_object('job', j.id));
end $f$;
revoke execute on function public.picked_up(uuid) from public, anon;
grant execute on function public.picked_up(uuid) to authenticated;

-- Delivered: finish_job moves it to finished; the time is kept and the map stops.
create or replace function public.delivery_done()
 returns trigger language plpgsql security definer set search_path to 'public'
as $f$
begin
  if public.is_delivery(new) and new.status = 'finished' and old.status = 'in_progress' then
    new.delivered_at := coalesce(new.delivered_at, now());
    delete from trips where job_id = new.id;
    delete from trip_keys where job_id = new.id;
  end if;
  return new;
end $f$;
drop trigger if exists delivery_done on jobs;
create trigger delivery_done before update of status on jobs for each row execute function public.delivery_done();

-- The live link, for anyone with the key (no sign-in): who's coming, how far, and what has happened. Only that person's
-- own end is named in full. It works until a day after delivery.
create or replace function public.track_link(p_key text)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $f$
declare e job_ends; j jobs; t trips; w profiles; s1 text; s2 text;
begin
  select * into e from job_ends where link_key = p_key;
  if not found then return null; end if;
  select * into j from jobs where id = e.job_id;
  if j.status in ('cancelled', 'refunded') or (j.delivered_at is not null and j.delivered_at < now() - interval '1 day') then return jsonb_build_object('gone', true); end if;
  select * into t from trips where job_id = j.id;
  select * into w from profiles where id = j.worker_id;
  select name into s1 from suburbs where id = j.suburb_id;
  select name into s2 from suburbs where id = j.drop_suburb_id;
  return jsonb_build_object(
    'stop', e.stop, 'name', e.name, 'title', coalesce(j.title, (select name from job_types where id = j.job_type_id)),
    'customer', public.first_name(j.customer_id), 'status', j.status,
    'worker', case when j.worker_id is null then null else public.first_name(j.worker_id) end,
    'worker_photo', case when j.worker_id is null then null else w.photo_path end,
    'address', case when e.stop = 'pickup' then j.address || ', ' || s1 else j.drop_address || ', ' || s2 end,
    'pickup_suburb', s1, 'drop_suburb', s2,
    'picked_up_at', j.picked_up_at, 'delivered_at', j.delivered_at,
    -- The person at the pickup stops seeing the worker once it's picked up.
    'trip', case when t.job_id is null or (e.stop = 'pickup' and j.picked_up_at is not null) then null else jsonb_build_object('lat', t.lat, 'lng', t.lng, 'heading', t.heading, 'updated_at', t.updated_at, 'started_at', t.started_at) end);
end $f$;
revoke execute on function public.track_link(text) from public;
grant execute on function public.track_link(text) to anon, authenticated;
