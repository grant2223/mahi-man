-- Quality levels: Save money, Good value, Top quality. Judged by numbers the platform records, live, no staff.
-- Off for the live app until next-build ships: settings.levels_auto = 'on' switches it over.
alter table workers add column if not exists established_year int check (established_year between 1900 and 2100);
alter table worker_credentials add column if not exists reminded_week_at timestamptz, add column if not exists reminded_expired_at timestamptz;

insert into settings(key, value) values
  ('levels_auto','off'), ('top_rating','4.8'), ('top_reviews','10'), ('top_jobs_12m','10'),
  ('top_answer_pct','90'), ('top_answer_min_leads','5'), ('save_price_pct','100'), ('save_min_quotes','3')
on conflict (key) do nothing;

-- A tradie's live numbers.
create or replace function public.level_stats(p_worker uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with w as (select * from workers where id = p_worker),
  mm as (select count(*) n, coalesce(sum(rating),0) s from reviews where to_id = p_worker),
  g as (select case when google_rating is not null then coalesce(google_reviews,0) else 0 end n, coalesce(google_rating,0) r from w),
  jb as (select count(*) n from jobs where worker_id = p_worker and status = 'confirmed' and coalesce(confirmed_at, finished_at, created_at) > now() - interval '12 months'),
  al as (
    select a.job_id, a.at,
      (exists (select 1 from job_offers o where o.job_id = a.job_id and o.worker_id = p_worker and o.created_at <= a.at + interval '24 hours')
       or exists (select 1 from job_passes x where x.job_id = a.job_id and x.worker_id = p_worker and x.created_at <= a.at + interval '24 hours')
       or exists (select 1 from jobs j where j.id = a.job_id and j.closes_at is not null and j.closes_at < a.at + interval '24 hours')) ok
    from job_alerted a join jobs j on j.id = a.job_id and j.trade
    where a.worker_id = p_worker and a.at < now() - interval '24 hours' and a.at > now() - interval '12 months'),
  pq as (
    select o.price_cents::numeric / percentile_cont(0.5) within group (order by x.price_cents) as ratio, max(o.created_at) at
    from job_offers o join job_offers x on x.job_id = o.job_id and x.price_cents is not null
    join jobs j on j.id = o.job_id and j.trade
    where o.worker_id = p_worker and o.price_cents is not null
    group by o.job_id, o.price_cents having count(x.*) >= 2),
  pql as (select ratio from pq order by at desc limit 10)
  select jsonb_build_object(
    'reviews', (select n from mm) + (select n from g),
    'rating', case when (select n from mm) + (select n from g) > 0
      then round(((select s from mm) + (select r * n from g)) / ((select n from mm) + (select n from g)), 1) end,
    'mm_reviews', (select n from mm), 'google_reviews', (select n from g),
    'jobs_12m', (select n from jb),
    'leads', (select count(*) from al),
    'answered_pct', case when (select count(*) from al) >= public.setting_num('top_answer_min_leads', 5)
      then round(100.0 * (select count(*) filter (where ok) from al) / (select count(*) from al)) end,
    'price_quotes', (select count(*) from pql),
    'price_pct', case when (select count(*) from pql) >= public.setting_num('save_min_quotes', 3)
      then round(100 * (select percentile_cont(0.5) within group (order by ratio) from pql)::numeric) end,
    'premium', public.is_premium(p_worker),
    'established_year', (select established_year from w))
$$;

-- Top quality: Premium, and the numbers. Answer rate only counts once they've had enough leads to judge.
create or replace function public.is_top_quality(p_worker uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  with s as (select public.level_stats(p_worker) v)
  select public.is_premium(p_worker)
    and coalesce((v->>'rating')::numeric, 0) >= public.setting_num('top_rating', 4.8)
    and coalesce((v->>'reviews')::int, 0) >= public.setting_num('top_reviews', 10)
    and coalesce((v->>'jobs_12m')::int, 0) >= public.setting_num('top_jobs_12m', 10)
    and coalesce((v->>'answered_pct')::numeric, 100) >= public.setting_num('top_answer_pct', 90)
  from s
$$;

-- Save money: their own quotes usually land at or under the middle of the other quotes on the same jobs.
-- Not enough quotes yet to tell: they're in.
create or replace function public.is_save_money(p_worker uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((public.level_stats(p_worker)->>'price_pct')::numeric <= public.setting_num('save_price_pct', 100), true)
$$;

create or replace function public.trade_open_to(w workers, j jobs) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.trade_fit(w, j) and (not j.trade or case
    when coalesce((select value from settings where key = 'levels_auto'), 'off') <> 'on'
      then j.priority is distinct from 'best' or w.top_status = 'approved'
    when j.priority = 'best' then public.is_top_quality(w.id)
    when j.priority = 'good' then public.is_save_money(w.id)
    else true end)
$$;

-- Jobs they fit but can't quote on yet (Top quality only), so they can see what it takes.
create or replace function public.locked_best_jobs() returns table(id uuid, job_name text, suburb text, distance_km numeric, asap boolean, start_at timestamptz, cover_path text, priority text)
language sql stable security definer set search_path to 'public' as $$
  select j.id, coalesce(j.title, jt.name), s.name, round(km_between(w.base_suburb_id, j.suburb_id)::numeric, 1), j.asap, j.start_at,
    (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1), j.priority
  from workers w join jobs j on j.status = 'searching' and j.trade and j.priority = 'best'
  join job_types jt on jt.id = j.job_type_id join suburbs s on s.id = j.suburb_id
  where w.id = auth.uid() and public.worker_eligible(w, j) and public.trade_fit(w, j) and not public.trade_open_to(w, j)
  order by j.searching_at desc
$$;

-- The tradie's own level screen: their numbers next to what each level needs.
create or replace function public.my_level() returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare w workers;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  return jsonb_build_object('stats', public.level_stats(w.id), 'top', public.is_top_quality(w.id), 'save', public.is_save_money(w.id),
    'need', jsonb_build_object('rating', public.setting_num('top_rating', 4.8), 'reviews', public.setting_num('top_reviews', 10),
      'jobs_12m', public.setting_num('top_jobs_12m', 10), 'answered_pct', public.setting_num('top_answer_pct', 90),
      'save_price_pct', public.setting_num('save_price_pct', 100)),
    'google_link', w.google_link, 'google_rating', w.google_rating, 'google_reviews', w.google_reviews);
end $$;

-- How many tradies can take each level for these services, so a customer never picks a level nobody can do.
create or replace function public.level_counts(p_skills int[]) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with t as (select w.id from workers w where w.approved and not w.suspended and public.is_tradie(w.id)
             and exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(p_skills)))
  select jsonb_build_object('good', (select count(*) from t where public.is_save_money(id)), 'better', (select count(*) from t),
    'best', (select count(*) from t where public.is_top_quality(id)))
$$;

-- Top tradie badge follows the numbers once levels are automatic. Runs every minute.
create or replace function public.levels_sync() returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce((select value from settings where key = 'levels_auto'), 'off') <> 'on' then return; end if;
  update workers w set top_status = case when public.is_top_quality(w.id) then 'approved' else 'none' end, top_decided_at = now()
  where public.is_tradie(w.id) and w.top_status is distinct from case when public.is_top_quality(w.id) then 'approved' else 'none' end;
end $$;
select cron.schedule('levels-sync', '* * * * *', 'select public.levels_sync()');

-- Licence and insurance: 30 days, 7 days, and the day it runs out (jobs stop then, by has_credential and offer_job).
create or replace function public.credential_reminders() returns void language plpgsql security definer set search_path to 'public' as $$
declare c record;
begin
  for c in select wc.id, wc.worker_id, wc.expiry, wc.reminded_at, wc.reminded_week_at, wc.reminded_expired_at, t.short
           from worker_credentials wc join credential_types t on t.id = wc.credential_type_id
           where wc.status = 'verified' and wc.expiry is not null and wc.expiry between current_date - 1 and current_date + 30
             and not exists (select 1 from worker_credentials n where n.worker_id = wc.worker_id and n.credential_type_id = wc.credential_type_id
                             and n.created_at > wc.created_at and n.status in ('pending','verified')) loop
    if c.expiry < current_date then
      if c.reminded_expired_at is null then
        perform public.notify(c.worker_id, format('Your %s has run out', c.short), 'Add the new one to get jobs again.', '/work', null, '{}'::jsonb);
        update worker_credentials set reminded_expired_at = now() where id = c.id;
      end if;
    elsif c.expiry <= current_date + 7 then
      if c.reminded_week_at is null then
        perform public.notify(c.worker_id, format('Your %s runs out %s', c.short, to_char(c.expiry, 'FMDD Mon')), 'Add the new one so you keep getting these jobs.', '/work', null, '{}'::jsonb);
        update worker_credentials set reminded_week_at = now(), reminded_at = coalesce(reminded_at, now()) where id = c.id;
      end if;
    elsif c.reminded_at is null then
      perform public.notify(c.worker_id, format('Your %s runs out %s', c.short, to_char(c.expiry, 'FMDD Mon')), 'Add the new one so you keep getting these jobs.', '/work', null, '{}'::jsonb);
      update worker_credentials set reminded_at = now() where id = c.id;
    end if;
  end loop;
end $$;

-- Year established: shown on their profile, never a requirement. Old app doesn't send it and nothing changes for it.
create or replace function public.trade_save_business(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $$
declare v_abn text := regexp_replace(coalesce(p->>'abn', ''), '\D', '', 'g'); v_acn text := regexp_replace(coalesce(p->>'acn', ''), '\D', '', 'g');
  v_kind text := p->>'kind'; v_email text := trim(coalesce(p->>'email', '')); v_phone text := regexp_replace(coalesce(p->>'phone', ''), '[^\d ]', '', 'g');
  v_year int := nullif(regexp_replace(coalesce(p->>'established', ''), '\D', '', 'g'), '')::int;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Finish your sign-up first'; end if;
  if v_kind not in ('sole', 'company') then raise exception 'Select sole trader or company'; end if;
  if not public.abn_valid(v_abn) then raise exception 'Check your ABN'; end if;
  if v_kind = 'company' and length(v_acn) <> 9 then raise exception 'Check your ACN'; end if;
  if (p->>'gst') is null then raise exception 'Select if you''re registered for GST'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'Add your business name'; end if;
  if length(trim(coalesce(p->>'address', ''))) < 8 then raise exception 'Add your business address'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 8 then raise exception 'Add your business phone'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check your business email'; end if;
  if v_year is not null and (v_year < 1900 or v_year > extract(year from now())::int) then raise exception 'Check the year you started'; end if;
  update workers set business_kind = v_kind, abn = v_abn, acn = case when v_kind = 'company' then v_acn end, gst = (p->>'gst')::boolean,
    business_name = left(trim(p->>'name'), 60), business_address = left(trim(p->>'address'), 120),
    business_dial = left(coalesce(nullif(p->>'dial', ''), '61'), 4), business_phone = left(trim(v_phone), 20),
    business_email = left(lower(v_email), 120), website = nullif(left(trim(coalesce(p->>'website', '')), 120), ''),
    established_year = case when p ? 'established' then v_year else established_year end
  where id = auth.uid();
end $$;

create or replace function public.trade_business() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('kind', business_kind, 'abn', abn, 'acn', acn, 'gst', gst, 'name', business_name, 'address', business_address,
    'dial', business_dial, 'phone', business_phone, 'email', business_email, 'website', website, 'established', established_year)
  from workers where id = auth.uid()
$$;

grant execute on function public.my_level(), public.level_counts(int[]) to authenticated;
grant execute on function public.level_counts(int[]) to anon;

-- Quote cards: the year the business started, shown as info.
create or replace function public.work_in(p_worker uuid, p_category integer, p_photos integer default 6, p_reviews integer default 1)
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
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
    'established', (select established_year from workers where id = p_worker),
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
$function$;
