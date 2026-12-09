-- Test accounts: a test account and a real account never meet on a job.
-- Jobs from test customers only reach test workers and tradies, and the other way round.
-- Job alerts that would cross between the two are dropped, broadcasts can go to test accounts only,
-- and only admin can mark an account as a test.

alter table public.profiles add column if not exists is_test boolean not null default false;

create or replace function public.is_test(p uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce((select is_test from profiles where id = p), false)
$function$;

-- Admin marks or unmarks a test account.
create or replace function public.admin_set_test(p_user uuid, p_test boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.staff_can('people') then raise exception 'Admins only'; end if;
  update profiles set is_test = p_test where id = p_user;
end $function$;

-- Users can't mark themselves (the column has no update grant either).
create or replace function public.guard_profile()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if not public.is_admin() and current_user = 'authenticated' then
    new.is_admin := old.is_admin; new.is_worker := old.is_worker; new.id_status := old.id_status;
    new.id_note := old.id_note; new.id_exempt := old.id_exempt; new.suspended := old.suspended; new.prepay_required := old.prepay_required;
    new.is_test := old.is_test;
  end if;
  return new;
end $function$;

-- Every job feed, job page and new-job alert goes through this: same world only.
create or replace function public.worker_eligible(w workers, j jobs)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select w.approved and not w.suspended and not w.needs_review and w.base_suburb_id is not null and j.customer_id <> w.id and public.can_be_paid(w)
    and public.is_test(w.id) = public.is_test(j.customer_id)
    and (public.abn_ok(w.abn) or not coalesce((select b.abn_only and b.until > now() from public.business_account_of(j.customer_id) b where b.id is not null), false))
    and (not j.women_only or exists (select 1 from profiles p where p.id = w.id and p.gender = 'woman'))
    and not exists (select 1 from skills k where k.id = any(j.skill_ids) and k.credential_type_id is not null
                    and not public.has_credential(w.id, k.credential_type_id))
    and case
      when w.id = any(j.invited) then true
      else (w.online or j.trade)
        and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
        and (not (select needs_insurance from job_types where id = j.job_type_id) or j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not (select needs_vehicle from job_types where id = j.job_type_id) or w.has_vehicle)
        and (not (select needs_driver from job_types where id = j.job_type_id) or public.has_credential(w.id, public.driver_type()))
        and (km_between(w.base_suburb_id, j.suburb_id) <=
              case when j.boosted or j.searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
                   then greatest(w.radius_km, least(w.radius_km * 2, setting_int('widen_max_km', 50)))
                   else w.radius_km end
             or exists (select 1 from worker_extra_suburbs x where x.worker_id = w.id and x.suburb_id = j.suburb_id))
    end
$function$;

-- The public job list (website Find page and the map): signed out or real accounts see real jobs, test accounts see test jobs.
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
    and (p_lat is null or public.km_to(p_lat, p_lng, s.lat, s.lng) <= p_km)
    and (p_lat is not null or p_area is null or s.area_id = p_area)
    and (cardinality(j.invited) = 0 or (j.open_at is not null and now() >= j.open_at))
  order by case when p_lat is not null then public.km_to(p_lat, p_lng, s.lat, s.lng) end nulls last, j.asap desc, j.start_at, j.searching_at
  limit 200
$function$;

-- Broadcasts: People "test" reaches test accounts only.
create or replace function public.broadcast_audience(f jsonb)
 returns setof uuid
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select u.id from public.user_facts() u
  where not u.suspended
    and case coalesce(f->>'people', 'everyone') when 'customers' then not u.is_worker when 'workers' then u.is_worker
                                                when 'test' then public.is_test(u.id) else true end
    and (f->>'area' is null or u.city_id = (f->>'area')::int)
    and (coalesce(jsonb_array_length(f->'suburbs'), 0) = 0 or u.suburb_id in (select (x)::int from jsonb_array_elements_text(f->'suburbs') x))
    and (f->>'skill' is null or (case when u.is_worker
          then exists (select 1 from worker_skills ws where ws.worker_id = u.id and ws.skill_id = (f->>'skill')::int)
          else exists (select 1 from jobs j where j.customer_id = u.id and (f->>'skill')::int = any(j.skill_ids)) end))
    and (f->>'booked' is null or (case when f->>'booked' = 'never'
          then not exists (select 1 from jobs j where (j.customer_id = u.id or j.worker_id = u.id) and j.worker_id is not null)
          else exists (select 1 from jobs j where (j.customer_id = u.id or j.worker_id = u.id) and j.worker_id is not null
                       and j.created_at > now() - make_interval(days => (f->>'booked')::int)) end))
    and (f->>'last_in' is null or (case when f->>'last_in' = 'not30' then coalesce(u.last_open, u.created_at) < now() - interval '30 days'
          else u.last_open > now() - make_interval(days => (f->>'last_in')::int) end))
    and (f->>'age' is null or u.age_band = f->>'age')
    and (f->>'gender' is null or u.gender = f->>'gender')
    and (f->>'nationality' is null or u.nationality = f->>'nationality')
    and (f->>'phone' is null or u.platform = f->>'phone')
    and (f->>'heard' is null or u.heard_from = f->>'heard')
    and (f->>'signed' is null or u.created_at > now() - make_interval(days => (f->>'signed')::int))
    and (coalesce((f->>'online')::boolean, false) = false or u.online)
$function$;

-- Last guard: an alert about a job never crosses between test and real accounts (admins still get theirs).
create or replace function public.notify(p_user uuid, p_title text, p_body text, p_url text, p_category text default null::text, p_data jsonb default '{}'::jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare k text := coalesce(p_data->>'kind', 'updates'); jid uuid; pic text; em text;
begin
  if k in ('jobs', 'messages', 'offers')
     and not coalesce((select (alert_prefs->>k)::boolean from profiles where id = p_user), k <> 'offers') then
    return;
  end if;
  if coalesce(p_data->>'job', '') ~ '^[0-9a-f-]{36}$' then jid := (p_data->>'job')::uuid;
  elsif coalesce(p_url, '') ~ '^/job/[0-9a-f-]{36}$' then jid := substring(p_url from 6)::uuid; end if;
  if jid is not null and not coalesce((select is_admin from profiles where id = p_user), false)
     and exists (select 1 from jobs x where x.id = jid and public.is_test(x.customer_id) <> public.is_test(p_user)) then
    return;
  end if;
  if k not in ('jobs', 'messages') then
    if jid is not null then
      select path into pic from job_media where job_id = jid and kind = 'photo' order by sort limit 1;
    end if;
    pic := coalesce(nullif(p_data->>'photo', ''), pic);
    insert into alerts(user_id, title, body, url, kind, photo, broadcast_id)
    values (p_user, p_title, p_body, p_url, k, pic, nullif(p_data->>'broadcast', '')::bigint);
  end if;
  insert into push_queue(user_id, title, body, url, category, data) values (p_user, p_title, p_body, p_url, p_category, coalesce(p_data, '{}'));
  if p_data ? 'email' and not exists (select 1 from push_tokens where user_id = p_user) then
    em := public.email_of(p_user);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'alert',
        jsonb_build_object('eyebrow', p_data->>'email', 'title', p_title, 'body', p_body, 'url', coalesce(p_url, '/')));
    end if;
  end if;
end $function$;
