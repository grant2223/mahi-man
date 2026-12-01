-- Next build: tradie or helping hand first, $$ to $$$$ levels, Top tradies (earned, checked by Mahi Man), women-only jobs.
-- Additive only while the current build is in store review: new columns with defaults, new functions.
-- Two existing functions gain a rule that only applies to jobs only the next build can create (priority 'best', women_only).

alter table jobs add column if not exists priority text check (priority in ('good','better','best'));
alter table jobs add column if not exists kind text check (kind in ('trade','help'));
alter table jobs add column if not exists size text;
alter table jobs add column if not exists access text;
alter table jobs add column if not exists women_only boolean not null default false;

alter table categories add column if not exists quote_cap int not null default 5;
alter table categories add column if not exists avail_minutes int not null default 30;
alter table categories add column if not exists asap_minutes int not null default 60;
alter table categories add column if not exists trade_hours int not null default 4;

alter table workers add column if not exists top_status text not null default 'none' check (top_status in ('none','applied','approved','declined'));
alter table workers add column if not exists top_reason text;
alter table workers add column if not exists top_applied_at timestamptz;
alter table workers add column if not exists top_decided_at timestamptz;
alter table workers add column if not exists google_link text;
alter table workers add column if not exists google_rating numeric(2,1);
alter table workers add column if not exists google_reviews int;
alter table workers add column if not exists top_refs jsonb not null default '[]'::jsonb;

insert into settings(key, value) values
  ('top_years','3'), ('top_google_rating','4.8'), ('top_google_reviews','20'), ('top_photos','10'), ('top_refs','2'), ('top_mm_jobs','0'),
  ('level_photo_good','https://images.unsplash.com/photo-1779636489740-6077a4198be6?w=400&q=75&auto=format&fit=crop'),
  ('level_photo_better','https://images.unsplash.com/photo-1724556295135-ff92b9aa0a55?w=400&q=75&auto=format&fit=crop'),
  ('level_photo_best','https://images.unsplash.com/photo-1762811054950-b74e0a055c80?w=400&q=75&auto=format&fit=crop')
on conflict (key) do nothing;

create or replace function public.setting_num(k text, d numeric) returns numeric language sql stable security definer set search_path = public as $fn$
  select coalesce((select nullif(value, '')::numeric from settings where key = k), d)
$fn$;

-- Photos of a worker's own finished jobs: work photos they added, plus after photos from their Mahi Man jobs.
create or replace function public.work_photo_paths(p_worker uuid) returns text[] language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(path order by created_at desc), '{}') from (
    select path, created_at from worker_work_photos where worker_id = p_worker
    union all
    select ph.path, ph.created_at from job_photos ph join jobs j on j.id = ph.job_id where j.worker_id = p_worker and ph.kind = 'after'
  ) x
$fn$;

-- The seven Top tradie checks for a business, each ok or not, with the detail shown beside it.
create or replace function public.top_checks_of(p_worker uuid) returns jsonb language sql stable security definer set search_path = public as $fn$
  with w as (select * from workers where id = p_worker), p as (select * from profiles where id = p_worker),
  lic as (
    select ct.short || coalesce(' ' || c.number, '') as d from worker_credentials c join credential_types ct on ct.id = c.credential_type_id
    where c.worker_id = p_worker and ct.trade and c.status = 'verified' and (c.expiry is null or c.expiry >= current_date) order by c.decided_at desc nulls last limit 1),
  needs_lic as (select exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = p_worker and k.trade and k.credential_type_id is not null) as v),
  ph as (select cardinality(public.work_photo_paths(p_worker)) as n)
  select jsonb_build_array(
    jsonb_build_object('key','id','ok', (select id_status = 'verified' from p), 'detail', (select full_name from p)),
    jsonb_build_object('key','abn','ok', (select coalesce(abn,'') <> '' from w), 'detail', (select 'ABN ' || abn from w)),
    jsonb_build_object('key','licence','ok', exists (select 1 from lic) or not (select v from needs_lic),
      'detail', coalesce((select d || ', current' from lic), 'Not needed for this trade')),
    jsonb_build_object('key','insurance','ok', (select insurance_expiry >= current_date from w),
      'detail', (select 'To ' || to_char(insurance_expiry, 'FMDD Mon YYYY') from w)),
    jsonb_build_object('key','google','ok', (select coalesce(google_rating,0) >= public.setting_num('top_google_rating',4.8) and coalesce(google_reviews,0) >= public.setting_num('top_google_reviews',20) from w),
      'detail', (select google_rating || ' from ' || google_reviews || ' reviews' from w where google_rating is not null)),
    jsonb_build_object('key','photos','ok', (select n from ph) >= public.setting_num('top_photos',10), 'detail', (select n || ' photos' from ph)),
    jsonb_build_object('key','refs','ok', (select jsonb_array_length(top_refs) from w) >= public.setting_num('top_refs',2),
      'detail', (select case when top_status = 'approved' then jsonb_array_length(top_refs) || ' called' else jsonb_array_length(top_refs) || ' added' end from w where jsonb_array_length(top_refs) > 0))
  )
$fn$;

create or replace function public.top_status() returns jsonb language plpgsql stable security definer set search_path = public as $fn$
declare w workers;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  return jsonb_build_object('status', w.top_status, 'reason', w.top_reason,
    'need', jsonb_build_object('years', public.setting_num('top_years',3), 'google_rating', public.setting_num('top_google_rating',4.8),
      'google_reviews', public.setting_num('top_google_reviews',20), 'photos', public.setting_num('top_photos',10), 'refs', public.setting_num('top_refs',2)),
    'checks', public.top_checks_of(w.id), 'photos', to_jsonb(public.work_photo_paths(w.id)),
    'google_link', w.google_link, 'google_rating', w.google_rating, 'google_reviews', w.google_reviews, 'refs', w.top_refs);
end $fn$;

create or replace function public.top_save_google(p_link text, p_rating numeric, p_reviews int) returns jsonb language plpgsql security definer set search_path = public as $fn$
begin
  if coalesce(trim(p_link),'') !~ '^https?://\S+\.\S+' then raise exception 'Add the link to your Google Business profile.'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Your rating is between 1 and 5.'; end if;
  if p_reviews is null or p_reviews < 1 then raise exception 'Add how many reviews.'; end if;
  update workers set google_link = trim(p_link), google_rating = round(p_rating, 1), google_reviews = p_reviews
   where id = auth.uid() and top_status in ('none','declined');
  return public.top_status();
end $fn$;

create or replace function public.top_save_refs(p_refs jsonb) returns jsonb language plpgsql security definer set search_path = public as $fn$
declare r jsonb;
begin
  if jsonb_typeof(p_refs) <> 'array' or jsonb_array_length(p_refs) < public.setting_num('top_refs',2) then raise exception 'Add % past customers.', public.setting_num('top_refs',2); end if;
  for r in select * from jsonb_array_elements(p_refs) loop
    if length(trim(coalesce(r->>'name',''))) < 2 or length(regexp_replace(coalesce(r->>'phone',''), '\D', '', 'g')) < 8 or length(trim(coalesce(r->>'job',''))) < 3 then
      raise exception 'Add a name, phone number and the job for each one.'; end if;
  end loop;
  update workers set top_refs = (select jsonb_agg(jsonb_build_object('name', trim(x->>'name'), 'phone', trim(x->>'phone'), 'job', trim(x->>'job'))) from jsonb_array_elements(p_refs) x)
   where id = auth.uid() and top_status in ('none','declined');
  return public.top_status();
end $fn$;

create or replace function public.top_apply() returns void language plpgsql security definer set search_path = public as $fn$
declare w workers;
begin
  select * into w from workers where id = auth.uid();
  if not found or not public.is_tradie(w.id) then raise exception 'Set up your business first'; end if;
  if w.top_status not in ('none','declined') then raise exception 'Already sent'; end if;
  if exists (select 1 from jsonb_array_elements(public.top_checks_of(w.id)) c where not coalesce((c->>'ok')::boolean, false)) then
    raise exception 'Finish every check first'; end if;
  update workers set top_status = 'applied', top_applied_at = now(), top_reason = null where id = w.id;
end $fn$;

create or replace function public.admin_top_apps() returns table(worker_id uuid, full_name text, photo_path text, business text, trade text, created_at timestamptz,
  abn text, abn_since text, licence text, licence_no text, insurance_to text, insurance_path text, google_link text, google_rating numeric, google_reviews int,
  refs jsonb, photos text[], mm_jobs bigint) language sql stable security definer set search_path = public as $fn$
  select w.id, p.full_name, p.photo_path, w.business_name,
    (select string_agg(k.name, ', ' order by k.name) from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade),
    w.top_applied_at, w.abn, 'check on ABN Lookup',
    (select ct.short from worker_credentials c join credential_types ct on ct.id = c.credential_type_id where c.worker_id = w.id and ct.trade and c.status = 'verified' order by c.decided_at desc nulls last limit 1),
    (select c.number from worker_credentials c join credential_types ct on ct.id = c.credential_type_id where c.worker_id = w.id and ct.trade and c.status = 'verified' order by c.decided_at desc nulls last limit 1),
    to_char(w.insurance_expiry, 'FMDD Mon YYYY'), w.insurance_path, w.google_link, w.google_rating, w.google_reviews, w.top_refs,
    public.work_photo_paths(w.id),
    (select count(*) from jobs j where j.worker_id = w.id and j.status in ('finished','confirmed'))
  from workers w join profiles p on p.id = w.id
  where public.staff_can('checks') and w.top_status = 'applied' order by w.top_applied_at
$fn$;

create or replace function public.admin_top_decide(p_worker uuid, p_approve boolean, p_reason text default null) returns void language plpgsql security definer set search_path = public as $fn$
begin
  if not public.staff_can('checks') then raise exception 'Admins only'; end if;
  update workers set top_status = case when p_approve then 'approved' else 'declined' end, top_reason = case when p_approve then null else nullif(trim(p_reason),'') end,
    top_decided_at = now() where id = p_worker and top_status = 'applied';
  if not found then raise exception 'Already decided'; end if;
  perform public.notify(p_worker,
    case when p_approve then 'You''re a Top tradie' else 'Top tradie: not this time' end,
    case when p_approve then 'You can now quote on $$$$ The best jobs.' else coalesce(nullif(trim(p_reason),''), 'Something didn''t check out.') || ' Fix it and apply again.' end,
    '/work/top', null, jsonb_build_object('kind', 'top'));
end $fn$;

-- Posting from the next build: everything create_job does, then the level, size, access, kind and women-only.
-- $$$$ The best is for Plus customers on tradie jobs.
create or replace function public.create_job_v2(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamptz, p_details text,
  p_media jsonb, p_price_cents integer, p_invited uuid[], p_open_after_minutes integer, p_included text[], p_excluded text[], p_skills integer[],
  p_budget_min_cents integer, p_budget_max_cents integer, p_pay_method text, p_urgent boolean, p_title text, p_extra_categories integer[],
  p_price_unit text, p_unit_price_cents integer, p_unit_qty numeric,
  p_priority text default 'good', p_kind text default null, p_size text default null, p_access text default null, p_women_only boolean default false)
returns uuid language plpgsql security definer set search_path = public as $fn$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false);
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select who you want'; end if;
  if p_priority = 'best' and not public.is_plus(auth.uid()) then raise exception 'The best tradies are for Plus members'; end if;
  if v_women and not exists (select 1 from profiles where id = auth.uid() and gender = 'woman') then v_women := false; end if;
  v_id := public.create_job(p_job_type, p_suburb, p_address, p_notes, p_asap, p_start_at, p_details, p_media, p_price_cents, p_invited, p_open_after_minutes,
    p_included, p_excluded, p_skills, p_budget_min_cents, p_budget_max_cents, p_pay_method, p_urgent, p_title, p_extra_categories, p_price_unit, p_unit_price_cents, p_unit_qty);
  update jobs set priority = coalesce(p_priority, 'good'), kind = p_kind, size = nullif(trim(coalesce(p_size,'')), ''), access = nullif(trim(coalesce(p_access,'')), ''), women_only = v_women
   where id = v_id;
  return v_id;
end $fn$;

-- A business fits a trade job (the rule trade_open_to has always had).
create or replace function public.trade_fit(w workers, j jobs) returns boolean language sql stable security definer set search_path = public as $fn$
  select not j.trade or (
    public.is_tradie(w.id)
    and coalesce(w.abn, '') <> '' and coalesce(trim(w.business_name), '') <> ''
    and w.business_kind is not null and coalesce(w.business_address, '') <> ''
    and exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(j.skill_ids)))
$fn$;

-- $$$$ The best trade jobs: only approved Top tradies see them, get alerted and can quote. Every other job is unchanged.
create or replace function public.trade_open_to(w workers, j jobs) returns boolean language sql stable security definer set search_path = public as $fn$
  select public.trade_fit(w, j) and (j.priority is distinct from 'best' or not j.trade or w.top_status = 'approved')
$fn$;

-- Women-only jobs go to women workers only. Every other job is unchanged.
create or replace function public.worker_eligible(w workers, j jobs) returns boolean language sql stable security definer set search_path = public as $fn$
  select w.approved and not w.suspended and not w.needs_review and w.base_suburb_id is not null and j.customer_id <> w.id and public.can_be_paid(w)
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
        and km_between(w.base_suburb_id, j.suburb_id) <=
            case when j.boosted or j.searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
                 then greatest(w.radius_km, least(w.radius_km * 2, setting_int('widen_max_km', 50)))
                 else w.radius_km end
    end
$fn$;

-- The next build's jobs list: available_jobs plus the level and job facts.
create or replace function public.available_jobs_v2() returns setof jsonb language sql stable security definer set search_path = public as $fn$
  select to_jsonb(a) || jsonb_build_object('priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access)
  from public.available_jobs() a join jobs j on j.id = a.id
$fn$;

-- $$$$ jobs a tradie could quote on once they're a Top tradie: shown locked, with Apply.
create or replace function public.locked_best_jobs() returns table(id uuid, job_name text, suburb text, distance_km numeric, asap boolean, start_at timestamptz, cover_path text, priority text)
language sql stable security definer set search_path = public as $fn$
  select j.id, coalesce(j.title, jt.name), s.name, round(km_between(w.base_suburb_id, j.suburb_id)::numeric, 1), j.asap, j.start_at,
    (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1), j.priority
  from workers w join jobs j on j.status = 'searching' and j.trade and j.priority = 'best'
  join job_types jt on jt.id = j.job_type_id join suburbs s on s.id = j.suburb_id
  where w.id = auth.uid() and w.top_status <> 'approved' and public.worker_eligible(w, j) and public.trade_fit(w, j)
  order by j.searching_at desc
$fn$;

-- Quotes and replies for a job, with whether each one is a Top tradie.
create or replace function public.offers_for_job_v2(p_job uuid) returns setof jsonb language sql stable security definer set search_path = public as $fn$
  select to_jsonb(o) || jsonb_build_object('top_worker', case when w.top_status = 'approved' then o.category end)
  from public.offers_for_job(p_job) o join workers w on w.id = o.worker_id
$fn$;

-- A worker or business profile, with the checks behind a Top tradie.
create or replace function public.worker_portfolio_v2(p_worker uuid, p_category integer) returns jsonb language sql stable security definer set search_path = public as $fn$
  select public.worker_portfolio(p_worker, p_category) || jsonb_build_object('top_checks',
    case when (select top_status from workers where id = p_worker) = 'approved' then public.top_checks_of(p_worker) end)
$fn$;

-- The three level photos on "Who do you want?". Set in settings.
create or replace function public.level_photos(p_category integer default null) returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_array((select value from settings where key = 'level_photo_good'), (select value from settings where key = 'level_photo_better'), (select value from settings where key = 'level_photo_best'))
$fn$;

-- How many ID-checked women work near a suburb, for the women-only switch.
create or replace function public.women_workers_near(p_suburb integer default null) returns int language sql stable security definer set search_path = public as $fn$
  select count(*)::int from workers w join profiles p on p.id = w.id
  where w.approved and not w.suspended and p.gender = 'woman' and p.id_status = 'verified'
    and (p_suburb is null or w.base_suburb_id is null or km_between(w.base_suburb_id, p_suburb) <= greatest(w.radius_km, 25))
$fn$;

grant execute on function public.top_status(), public.top_save_google(text, numeric, int), public.top_save_refs(jsonb), public.top_apply(),
  public.admin_top_apps(), public.admin_top_decide(uuid, boolean, text), public.available_jobs_v2(), public.locked_best_jobs(),
  public.offers_for_job_v2(uuid), public.worker_portfolio_v2(uuid, integer), public.level_photos(integer), public.women_workers_near(integer),
  public.create_job_v2(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, text, text, text, text, boolean) to authenticated;
