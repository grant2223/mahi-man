-- Jobs near you: your own posted jobs showed in your own list (and did nothing when tapped,
-- because job_preview leaves them out). The list now leaves them out too.
create or replace function public.jobs_feed(p_area integer default null::integer, p_lat double precision default null::double precision, p_lng double precision default null::double precision, p_km integer default 50)
 returns table(id uuid, job_name text, category_id integer, category text, icon text, suburb text, asap boolean, start_at timestamp with time zone, pay_cents integer, has_video boolean, cover_path text, customer_verified boolean, distance_km numeric)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select j.id, coalesce(j.title, jt.name), c.id, c.name, coalesce(c.icon,'other'), s.name, j.asap, j.start_at, j.price_cents,
         exists (select 1 from job_media m where m.job_id = j.id and m.kind = 'video'),
         case when auth.uid() is not null and public.can_see_job(j.id)
              then (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1) end,
         p.id_status = 'verified',
         case when p_lat is not null then round(public.km_to(p_lat, p_lng, s.lat, s.lng)::numeric, 0) end
  from jobs j
  join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id
  join suburbs s on s.id = j.suburb_id
  join profiles p on p.id = j.customer_id
  where j.status = 'searching' and not p.suspended
    and p.is_test = public.is_test(auth.uid())
    and j.customer_id is distinct from auth.uid()
    and (p_lat is null or public.km_to(p_lat, p_lng, s.lat, s.lng) <= p_km)
    and (p_lat is not null or p_area is null or s.area_id = p_area)
    and (cardinality(j.invited) = 0 or (j.open_at is not null and now() >= j.open_at))
  order by case when p_lat is not null then public.km_to(p_lat, p_lng, s.lat, s.lng) end nulls last, j.asap desc, j.start_at, j.searching_at
  limit 200
$function$;

-- Also: a job whose replies have closed (time up or full) no longer shows in Jobs near you,
-- because no one can reply to it. Same as job_preview's can_reply.
create or replace function public.jobs_feed(p_area integer default null::integer, p_lat double precision default null::double precision, p_lng double precision default null::double precision, p_km integer default 50)
 returns table(id uuid, job_name text, category_id integer, category text, icon text, suburb text, asap boolean, start_at timestamp with time zone, pay_cents integer, has_video boolean, cover_path text, customer_verified boolean, distance_km numeric)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select j.id, coalesce(j.title, jt.name), c.id, c.name, coalesce(c.icon,'other'), s.name, j.asap, j.start_at, j.price_cents,
         exists (select 1 from job_media m where m.job_id = j.id and m.kind = 'video'),
         case when auth.uid() is not null and public.can_see_job(j.id)
              then (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1) end,
         p.id_status = 'verified',
         case when p_lat is not null then round(public.km_to(p_lat, p_lng, s.lat, s.lng)::numeric, 0) end
  from jobs j
  join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id
  join suburbs s on s.id = j.suburb_id
  join profiles p on p.id = j.customer_id
  where j.status = 'searching' and not p.suspended
    and p.is_test = public.is_test(auth.uid())
    and j.customer_id is distinct from auth.uid()
    and (j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap))
    and (p_lat is null or public.km_to(p_lat, p_lng, s.lat, s.lng) <= p_km)
    and (p_lat is not null or p_area is null or s.area_id = p_area)
    and (cardinality(j.invited) = 0 or (j.open_at is not null and now() >= j.open_at))
  order by case when p_lat is not null then public.km_to(p_lat, p_lng, s.lat, s.lng) end nulls last, j.asap desc, j.start_at, j.searching_at
  limit 200
$function$;

-- Work's "N jobs near you" count and map pins counted helping-hand jobs whose replies had closed
-- (time up, or all replies in). They now leave those out, the same as the list above.
-- Edited in place from the live definition, so nothing else in worker_home changes.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.worker_home()'::regprocedure);
  n := replace(d, E'where j.status = ''searching'' and public.worker_eligible(w, j)), ''[]''::jsonb),',
    E'where j.status = ''searching'' and public.worker_eligible(w, j)\n          and (j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap))), ''[]''::jsonb),');
  if n = d then raise exception 'worker_home: near list not found'; end if;
  execute n;
end $$;
