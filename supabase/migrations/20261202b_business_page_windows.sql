-- Next build, part 2. Additive while the current build is in store review.
-- 1. Business page: video, logo, about line, checked by Mahi Man. Work photos get checked too.
-- 2. Replies and quotes: a cap per job, a window to reply (business hours for tradies, paused overnight), widened and extended once,
--    48 hours to select someone or the job closes. Only jobs posted from the next build carry a cap, so today's jobs are unchanged.
-- 3. Level photos on "Who do you want?" come from real finished work at each level.

-- ---------- Work photos: checked before they show (the next build sends them as 'checking'; the current app's stay live) ----------
alter table worker_work_photos add column if not exists status text not null default 'live' check (status in ('checking','live','rejected'));
alter table worker_work_photos add column if not exists reason text;
alter table worker_work_photos add column if not exists decided_at timestamptz;

create or replace function public.work_photo_paths(p_worker uuid) returns text[] language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(path order by created_at desc), '{}') from (
    select path, created_at from worker_work_photos where worker_id = p_worker and status = 'live'
    union all
    select ph.path, ph.created_at from job_photos ph join jobs j on j.id = ph.job_id where j.worker_id = p_worker and ph.kind = 'after'
  ) x
$fn$;

create or replace function public.work_in(p_worker uuid, p_category integer, p_photos integer default 6, p_reviews integer default 1)
returns jsonb language sql stable security definer set search_path = public as $fn$
  with done as (
    select j.id, j.title, j.confirmed_at, s.name suburb from jobs j join job_types t on t.id = j.job_type_id join suburbs s on s.id = j.suburb_id
    where j.worker_id = p_worker and j.status = 'confirmed' and (t.category_id = p_category or p_category = any(coalesce(j.extra_categories, '{}'))))
  , rv as (
    select r.comment, r.recommend, r.created_at, split_part(pr.full_name, ' ', 1) who, d.title, d.suburb
    from reviews r join done d on d.id = r.job_id join profiles pr on pr.id = r.from_id
    where r.to_id = p_worker and public.review_revealed(r.job_id, r.from_id, r.to_id, r.created_at))
  , jp as (
    select p.path, 'job'::text src, d.suburb, d.confirmed_at at from job_photos p join done d on d.id = p.job_id join jobs j on j.id = d.id
    where p.kind = 'after' and j.portfolio_ok)
  , wp as (select w.path, 'work'::text src, null::text suburb, w.created_at at from worker_work_photos w where w.worker_id = p_worker and w.category_id = p_category and w.status = 'live')
  , ph as (select * from (select * from jp order by at desc limit p_photos) a union all select * from (select * from wp order by at desc limit p_photos) b)
  select jsonb_build_object(
    'category_id', c.id, 'category', c.name, 'icon', c.icon,
    'jobs', (select count(*) from done),
    'reviewed', (select count(*) from rv), 'recommended', (select count(*) from rv where recommend),
    'years', (select max(t.years) from worker_job_types t join job_types a on a.id = t.job_type_id where t.worker_id = p_worker and a.category_id = p_category),
    'skills', coalesce((select jsonb_agg(k.name order by k.sort, k.name) from worker_skills ws join skills k on k.id = ws.skill_id
        where ws.worker_id = p_worker and k.category_id = p_category and k.kind = 'skill' and k.active
          and (k.credential_type_id is null or public.has_credential(p_worker, k.credential_type_id))), '[]'::jsonb),
    'gear', coalesce((select jsonb_agg(k.name order by k.sort, k.name) from worker_skills ws join skills k on k.id = ws.skill_id
        where ws.worker_id = p_worker and k.category_id = p_category and k.kind = 'gear' and k.active), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'src', src, 'suburb', suburb) order by (src = 'job') desc, at desc)
        from (select * from ph order by (src = 'job') desc, at desc limit p_photos) x), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('comment', comment, 'who', who, 'job', title, 'suburb', suburb, 'at', created_at) order by created_at desc)
        from (select * from rv where nullif(trim(comment), '') is not null order by recommend desc, created_at desc limit p_reviews) y), '[]'::jsonb))
  from categories c where c.id = p_category
$fn$;

-- ---------- Business page ----------
create table if not exists business_media (
  id bigserial primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  kind text not null check (kind in ('video','logo','about')),
  path text, poster text, seconds int, text text,
  status text not null default 'checking' check (status in ('checking','live','rejected')),
  reason text, created_at timestamptz not null default now(), decided_at timestamptz
);
create index if not exists business_media_worker on business_media(worker_id, kind, created_at desc);
alter table business_media enable row level security;

-- No contact details anywhere on a business page: every booking goes through Mahi Man.
create or replace function public.has_contact(t text) returns boolean language sql immutable as $fn$
  select coalesce(t, '') ~* '(\d[\s\-.]*){8,}|@|https?://|www\.|\.(com|net|org|au|nz|io|co)\b|instagram|facebook|tiktok|whatsapp'
$fn$;

create or replace function public.biz_item(p_worker uuid, p_kind text, p_live boolean) returns jsonb language sql stable security definer set search_path = public as $fn$
  select to_jsonb(x) from (select id, path, text, poster, seconds, status, reason from business_media
    where worker_id = p_worker and kind = p_kind and (not p_live or status = 'live') order by created_at desc limit 1) x
$fn$;

create or replace function public.business_page_mine() returns jsonb language plpgsql stable security definer set search_path = public as $fn$
declare w workers;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  return jsonb_build_object('worker_id', w.id, 'name', w.business_name,
    'logo', public.biz_item(w.id, 'logo', false), 'video', public.biz_item(w.id, 'video', false), 'about', public.biz_item(w.id, 'about', false),
    'photos', jsonb_build_object(
      'live', (select count(*) from worker_work_photos where worker_id = w.id and status = 'live'),
      'checking', (select count(*) from worker_work_photos where worker_id = w.id and status = 'checking'),
      'rejected', (select count(*) from worker_work_photos where worker_id = w.id and status = 'rejected')));
end $fn$;

create or replace function public.business_media_add(p_kind text, p_path text, p_poster text, p_seconds int, p_text text) returns void
language plpgsql security definer set search_path = public as $fn$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from workers where id = uid) then raise exception 'Finish your sign-up first'; end if;
  if p_kind not in ('video','logo','about') then raise exception 'Unknown item'; end if;
  if p_kind in ('video','logo') and (p_path is null or split_part(p_path, '/', 1) <> uid::text) then raise exception 'Upload it again'; end if;
  if p_kind = 'video' and (p_seconds is null or p_seconds > 31) then raise exception 'Keep it to 30 seconds'; end if;
  if p_kind = 'about' then
    if length(trim(coalesce(p_text, ''))) < 10 then raise exception 'Write a line about your business'; end if;
    if length(trim(p_text)) > 140 then raise exception 'Keep it to 140 letters'; end if;
    if public.has_contact(p_text) then raise exception 'No phone numbers, emails, websites or social handles. Every booking goes through Mahi Man.'; end if;
  end if;
  -- A new one replaces one that hasn't been checked yet.
  delete from business_media where worker_id = uid and kind = p_kind and status <> 'live';
  insert into business_media(worker_id, kind, path, poster, seconds, text)
  values (uid, p_kind, p_path, p_poster, p_seconds, nullif(trim(coalesce(p_text, '')), ''));
end $fn$;

create or replace function public.business_media_remove(p_id bigint) returns void language sql security definer set search_path = public as $fn$
  delete from business_media where id = p_id and worker_id = auth.uid()
$fn$;

create or replace function public.admin_media_queue() returns table(src text, id bigint, kind text, path text, poster text, seconds int, text text,
  created_at timestamptz, worker_id uuid, who text, business text) language sql stable security definer set search_path = public as $fn$
  select * from (
    select 'biz'::text, m.id, m.kind, m.path, m.poster, m.seconds, m.text, m.created_at, m.worker_id, p.full_name, w.business_name
    from business_media m join workers w on w.id = m.worker_id join profiles p on p.id = m.worker_id where m.status = 'checking'
    union all
    select 'photo'::text, x.id::bigint, 'photo'::text, x.path, null, null, null, x.created_at, x.worker_id, p.full_name, w.business_name
    from worker_work_photos x join workers w on w.id = x.worker_id join profiles p on p.id = x.worker_id where x.status = 'checking'
  ) q where public.staff_can('checks') order by created_at
$fn$;

create or replace function public.admin_media_decide(p_src text, p_id bigint, p_ok boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $fn$
declare v_worker uuid; v_kind text;
begin
  if not public.staff_can('checks') then raise exception 'Admins only'; end if;
  if p_src = 'biz' then
    update business_media set status = case when p_ok then 'live' else 'rejected' end, reason = case when p_ok then null else p_reason end, decided_at = now()
     where id = p_id and status = 'checking' returning worker_id, kind into v_worker, v_kind;
    if v_worker is null then raise exception 'Already decided'; end if;
    if p_ok then delete from business_media where worker_id = v_worker and kind = v_kind and status = 'live' and id <> p_id; end if;
  elsif p_src = 'photo' then
    update worker_work_photos set status = case when p_ok then 'live' else 'rejected' end, reason = case when p_ok then null else p_reason end, decided_at = now()
     where id = p_id and status = 'checking' returning worker_id into v_worker;
    if v_worker is null then raise exception 'Already decided'; end if;
    v_kind := 'photo';
  else raise exception 'Unknown item'; end if;
  perform public.notify(v_worker,
    case when p_ok then 'Your business page is updated' else 'Not approved for your page' end,
    case when p_ok then 'It shows to customers now.' else 'It ' || coalesce(nullif(trim(p_reason), ''), 'didn''t meet the rules') || '. Fix it and send it again.' end,
    '/work/page', null, jsonb_build_object('kind', 'page'));
end $fn$;

-- ---------- Replies and quotes: cap, window, widen and extend once, 48 hours to select ----------
alter table jobs add column if not exists quote_cap int;
alter table jobs add column if not exists closes_at timestamptz;
alter table jobs add column if not exists decide_by timestamptz;
alter table jobs add column if not exists widened_at timestamptz;

-- Business hours run 7 am to 6 pm Brisbane time. A tradie's window pauses overnight.
create or replace function public.add_work_hours(p_from timestamptz, p_hours numeric) returns timestamptz language plpgsql immutable as $fn$
declare loc timestamp := p_from at time zone 'Australia/Brisbane'; rest interval := make_interval(secs => p_hours * 3600); room interval;
begin
  loop
    if loc::time < time '07:00' then loc := date_trunc('day', loc) + interval '7 hours';
    elsif loc::time >= time '18:00' then loc := date_trunc('day', loc) + interval '1 day 7 hours'; end if;
    room := date_trunc('day', loc) + interval '18 hours' - loc;
    if rest <= room then return (loc + rest) at time zone 'Australia/Brisbane'; end if;
    rest := rest - room;
    loc := date_trunc('day', loc) + interval '1 day 7 hours';
  end loop;
end $fn$;

create or replace function public.reply_window_end(j jobs, p_from timestamptz) returns timestamptz language sql stable security definer set search_path = public as $fn$
  select case when j.trade then public.add_work_hours(p_from, coalesce(c.trade_hours, 4))
              when j.asap then p_from + make_interval(mins => coalesce(c.asap_minutes, 60))
              else p_from + make_interval(mins => coalesce(c.avail_minutes, 30)) end
  from job_types t left join categories c on c.id = t.category_id where t.id = j.job_type_id
$fn$;

-- Replies counted against the cap: live ones from anyone else.
create or replace function public.replies_in(p_job uuid, p_except uuid default null) returns int language sql stable security definer set search_path = public as $fn$
  select count(*)::int from job_offers o where o.job_id = p_job and (p_except is null or o.worker_id <> p_except)
    and (o.status = 'chosen' or (o.status = 'pending' and o.expires_at > now()))
$fn$;

create or replace function public.create_job_v2(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamptz, p_details text,
  p_media jsonb, p_price_cents integer, p_invited uuid[], p_open_after_minutes integer, p_included text[], p_excluded text[], p_skills integer[],
  p_budget_min_cents integer, p_budget_max_cents integer, p_pay_method text, p_urgent boolean, p_title text, p_extra_categories integer[],
  p_price_unit text, p_unit_price_cents integer, p_unit_qty numeric,
  p_priority text default 'good', p_kind text default null, p_size text default null, p_access text default null, p_women_only boolean default false)
returns uuid language plpgsql security definer set search_path = public as $fn$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false); j jobs;
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select who you want'; end if;
  if p_priority = 'best' and not public.is_plus(auth.uid()) then raise exception 'The best tradies are for Plus members'; end if;
  if v_women and not exists (select 1 from profiles where id = auth.uid() and gender = 'woman') then v_women := false; end if;
  v_id := public.create_job(p_job_type, p_suburb, p_address, p_notes, p_asap, p_start_at, p_details, p_media, p_price_cents, p_invited, p_open_after_minutes,
    p_included, p_excluded, p_skills, p_budget_min_cents, p_budget_max_cents, p_pay_method, p_urgent, p_title, p_extra_categories, p_price_unit, p_unit_price_cents, p_unit_qty);
  update jobs set priority = coalesce(p_priority, 'good'), kind = p_kind, size = nullif(trim(coalesce(p_size,'')), ''), access = nullif(trim(coalesce(p_access,'')), ''), women_only = v_women,
    quote_cap = greatest(5, least(8, coalesce((select c.quote_cap from job_types t join categories c on c.id = t.category_id where t.id = p_job_type), 5)))
   where id = v_id returning * into j;
  update jobs set closes_at = public.reply_window_end(j, coalesce(j.searching_at, now())) where id = v_id returning * into j;
  update jobs set decide_by = j.closes_at + interval '48 hours' where id = v_id;
  return v_id;
end $fn$;

-- offer_job: unchanged, plus the cap and window on jobs that carry them (only jobs from the next build).
create or replace function public.offer_job(p_job uuid, p_eta_minutes integer default null, p_price_cents integer default null, p_included text default null, p_can_come_at timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = public as $fn$
declare w workers; j jobs; v_exp timestamptz := now() + interval '15 minutes'; o job_offers; v_qbcc int;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  if public.provider_owing(w.id) >= public.setting_int('provider_block_owing_cents', 5000) then
    raise exception 'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep taking jobs.', public.money_txt(public.provider_owing(w.id));
  end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'searching' then raise exception 'This job has been taken'; end if;
  if j.quote_cap is not null then
    if j.closes_at is not null and j.closes_at < now()
       and not exists (select 1 from job_offers x where x.job_id = j.id and x.worker_id = w.id and x.status = 'pending' and x.expires_at > now()) then
      raise exception 'Replies have closed for this job'; end if;
    if public.replies_in(j.id, w.id) >= j.quote_cap then raise exception 'This job has all the replies it can take'; end if;
  end if;
  if j.trade then
    if w.business_kind is null or coalesce(w.business_address, '') = '' or coalesce(w.business_email, '') = '' then raise exception 'Finish your business profile to quote on this job'; end if;
    if coalesce(trim(w.business_name), '') = '' then raise exception 'Add your business name to quote on this job'; end if;
    if coalesce(w.abn, '') = '' then raise exception 'Add your ABN to quote on this job'; end if;
    if w.insurance_expiry is null or w.insurance_expiry < current_date then raise exception 'Add your public liability insurance to quote on this job'; end if;
    if p_price_cents > public.setting_int('qbcc_over_cents', 330000)
       and exists (select 1 from skills k where k.id = any(j.skill_ids) and k.qbcc_over) then
      select id into v_qbcc from credential_types where name = 'QBCC licence';
      if v_qbcc is null or not public.has_credential(w.id, v_qbcc) then
        raise exception 'Quotes over $% need a QBCC licence', to_char(public.setting_int('qbcc_over_cents', 330000) / 100, 'FM9,999,999');
      end if;
    end if;
  end if;
  if not public.worker_eligible(w, j) or public.blocked_between(w.id, j.customer_id) then raise exception 'This job is not available to you'; end if;
  if not public.can_be_paid(w) then raise exception 'Add your PayID or bank account to go online'; end if;
  if not j.trade then
    if exists (select 1 from jobs where worker_id = w.id and status in ('accepted','in_progress')) then raise exception 'Finish your current job first'; end if;
    if p_eta_minutes is null or p_eta_minutes not between 5 and 240 then raise exception 'Select when you can be there'; end if;
    insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at)
    values (p_job, w.id, p_eta_minutes, 'pending', now(), v_exp)
    on conflict (job_id, worker_id) do update set eta_minutes = excluded.eta_minutes, status = 'pending', created_at = now(), expires_at = v_exp;
    return v_exp;
  end if;
  if p_price_cents is null or p_price_cents < 2000 or p_price_cents > 5000000 then raise exception 'Add your price'; end if;
  if p_can_come_at is null or p_can_come_at < now() - interval '5 minutes' or p_can_come_at > now() + interval '14 days' then raise exception 'Select when you can come'; end if;
  select * into o from job_offers where job_id = p_job and worker_id = w.id;
  if not (found and o.status = 'pending' and o.price_cents is not null and o.expires_at > now()) and not public.trade_open_to(w, j) then
    if not public.is_tradie(w.id) then raise exception 'Join as a tradie first'; end if;
    if not exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(j.skill_ids)) then
      raise exception 'Add this trade to your trades to quote'; end if;
    if not public.is_premium(w.id) and not public.trade_standard_open(j) then raise exception 'This job opens to you soon'; end if;
    raise exception 'This job has all the quotes it can take for now';
  end if;
  v_exp := now() + make_interval(hours => public.setting_int('trade_quiet_hours', 48));
  insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at, price_cents, included, can_come_at, credit_used, credit_back_at)
  values (p_job, w.id, 60, 'pending', now(), v_exp, p_price_cents, nullif(left(trim(coalesce(p_included, '')), 200), ''), p_can_come_at, false, null)
  on conflict (job_id, worker_id) do update set status = 'pending', created_at = now(), expires_at = excluded.expires_at,
    price_cents = excluded.price_cents, included = excluded.included, can_come_at = excluded.can_come_at, credit_used = false, credit_back_at = null;
  return v_exp;
end $fn$;

-- Every minute: a job whose window closed short of replies is sent further out and given the window again, once.
-- A job nobody was selected for by its decide-by time closes.
create or replace function public.quote_windows() returns void language plpgsql security definer set search_path = public as $fn$
declare j jobs; v_end timestamptz;
begin
  for j in select * from jobs where status = 'searching' and quote_cap is not null and closes_at < now() and widened_at is null
             and public.replies_in(id) < quote_cap for update skip locked loop
    v_end := public.reply_window_end(j, now());
    update jobs set widened_at = now(), boosted = true, closes_at = v_end, decide_by = v_end + interval '48 hours' where id = j.id returning * into j;
    perform public.notify_new_job(j);
    perform public.notify(j.customer_id, 'More time for replies', 'Few replies so far, so your job has gone out further and has more time.', '/job/' || j.id, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
  end loop;
  for j in select * from jobs where status = 'searching' and decide_by is not null and decide_by < now() for update skip locked loop
    update jobs set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system', cancel_kind = 'expired', cancel_reason = 'Nobody was selected in time' where id = j.id;
    update job_offers set status = 'lost' where job_id = j.id and status = 'pending';
    perform public.notify(j.customer_id, 'Your job closed', coalesce(j.title, 'Your job') || ' closed because nobody was selected in time. Post it again any time.', '/job/' || j.id, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
  end loop;
end $fn$;

select cron.schedule('quote-windows', '* * * * *', 'select public.quote_windows()')
where not exists (select 1 from cron.job where jobname = 'quote-windows');

-- The next build's jobs list: available_jobs plus the level, job facts, replies against the cap and serious-customer signals.
create or replace function public.available_jobs_v2() returns setof jsonb language sql stable security definer set search_path = public as $fn$
  select to_jsonb(a) || jsonb_build_object('priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access,
    'quotes_in', public.replies_in(j.id), 'quote_cap', j.quote_cap, 'closes_at', j.closes_at,
    'can_reply', j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap),
    'cant_reason', case when j.quote_cap is null then null when j.closes_at is not null and j.closes_at <= now() then 'Replies have closed'
                        when public.replies_in(j.id) >= j.quote_cap then 'Full' end,
    'customer_card', (select card_last4 is not null from profiles where id = j.customer_id),
    'customer_paid_jobs', (select count(*) from jobs x where x.customer_id = j.customer_id and x.status = 'confirmed'),
    'customer_cancel_pct', (select case when count(*) >= 3 then round(100.0 * count(*) filter (where x.status = 'cancelled' and x.cancelled_by is distinct from 'system') / count(*)) end
                            from jobs x where x.customer_id = j.customer_id and x.status <> 'awaiting_payment'))
  from public.available_jobs() a join jobs j on j.id = a.id
$fn$;

-- Quotes and replies for a job, with whether each one is a Top tradie and the Recommended order:
-- Top tradies first, then their rating in this kind of work, then how many of these jobs they've done, then price.
create or replace function public.offers_for_job_v2(p_job uuid) returns setof jsonb language sql stable security definer set search_path = public as $fn$
  select to_jsonb(o) || jsonb_build_object('top_worker', case when w.top_status = 'approved' then o.category end,
    'rank', row_number() over (order by (w.top_status = 'approved') desc, o.cat_rating desc nulls last, o.cat_jobs desc nulls last, o.price_cents asc nulls last))
  from public.offers_for_job(p_job) o join workers w on w.id = o.worker_id
$fn$;

-- A worker or business profile: the checks behind a Top tradie, and the business page (only what's been checked).
create or replace function public.worker_portfolio_v2(p_worker uuid, p_category integer) returns jsonb language sql stable security definer set search_path = public as $fn$
  select public.worker_portfolio(p_worker, p_category) || jsonb_build_object(
    'top_checks', case when w.top_status = 'approved' then public.top_checks_of(p_worker) end,
    'business', case when coalesce(trim(w.business_name), '') <> '' and public.is_tradie(w.id) then jsonb_build_object(
      'name', w.business_name,
      'logo', public.biz_item(w.id, 'logo', true)->>'path',
      'about', public.biz_item(w.id, 'about', true)->>'text',
      'video', public.biz_item(w.id, 'video', true)->>'path',
      'poster', public.biz_item(w.id, 'video', true)->>'poster',
      'seconds', (public.biz_item(w.id, 'video', true)->>'seconds')::int) end)
  from workers w where w.id = p_worker
$fn$;

-- The three level photos on "Who do you want?": real finished work in this kind of work.
-- The best: from a Top tradie. Mid to high: from someone rated 4.5 or more. Low to mid: anyone's. Falls back to the photos in settings.
create or replace function public.level_photos(p_category integer default null) returns jsonb language sql stable security definer set search_path = public as $fn$
  with ph as (
    select x.path, 'work'::text src, x.created_at at, x.worker_id from worker_work_photos x where x.status = 'live' and x.category_id = p_category
    union all
    select p.path, 'job'::text, j.confirmed_at, j.worker_id from job_photos p join jobs j on j.id = p.job_id join job_types t on t.id = j.job_type_id
    where p.kind = 'after' and j.portfolio_ok and j.status = 'confirmed' and t.category_id = p_category),
  r as (select ph.*, w.top_status, coalesce(public.rating_of(ph.worker_id), 0) rating from ph join workers w on w.id = ph.worker_id)
  select jsonb_build_array(
    coalesce((select jsonb_build_object('path', path, 'src', src) from r where top_status <> 'approved' and rating < 4.5 order by at desc limit 1),
             to_jsonb((select value from settings where key = 'level_photo_good'))),
    coalesce((select jsonb_build_object('path', path, 'src', src) from r where top_status <> 'approved' and rating >= 4.5 order by at desc limit 1),
             to_jsonb((select value from settings where key = 'level_photo_better'))),
    coalesce((select jsonb_build_object('path', path, 'src', src) from r where top_status = 'approved' order by at desc limit 1),
             to_jsonb((select value from settings where key = 'level_photo_best'))))
$fn$;

grant execute on function public.business_page_mine(), public.business_media_add(text, text, text, int, text), public.business_media_remove(bigint),
  public.admin_media_queue(), public.admin_media_decide(text, bigint, boolean, text) to authenticated;
