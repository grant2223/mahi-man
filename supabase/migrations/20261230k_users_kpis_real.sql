-- Users > Summary figures count real people only (30 Dec). "Stopped using it" was counting phones that opened the app
-- without an account, so it showed 73 with 40 accounts. Online hours now count approved, real workers only.
create or replace function public.users_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  with su as (select p.is_worker from profiles_real p where p.created_at >= p_from and p.created_at < p_to),
  op as (select coalesce(user_id::text, install_id::text) as who, (opened_at at time zone 'Australia/Brisbane')::date as d from app_opens
         where opened_at >= p_from and opened_at < p_to and (user_id is null or user_id in (select id from profiles_real))),
  bk as (select distinct j.customer_id from jobs_real j where j.created_at >= p_from and j.created_at < p_to and j.worker_id is not null and not j.trade),
  ol as (select l.worker_id, extract(epoch from least(coalesce(l.ended_at, now()), p_to) - greatest(l.started_at, p_from)) / 3600.0 as h
         from worker_online_log l where l.started_at < p_to and coalesce(l.ended_at, now()) > p_from and l.worker_id in (select id from workers_real)),
  lastopen as (select a.user_id, max(a.opened_at) as m from app_opens a where a.user_id in (select id from profiles_real) group by 1)
  select jsonb_build_object(
    'signups', (select count(*) from su), 'signups_c', (select count(*) from su where not is_worker), 'signups_w', (select count(*) from su where is_worker),
    'opened', (select count(distinct who) from op),
    'most_days', (select case when count(distinct who) = 0 then null else round(100.0 * (select avg(n) from (select count(distinct who) n from op group by d) x) / count(distinct who)) end from op),
    'booked', (select count(*) from bk),
    'repeat', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where exists (
        select 1 from jobs_real j2 where j2.customer_id = bk.customer_id and j2.worker_id is not null and j2.created_at < p_from)) / count(*)) end from bk),
    'took', (select count(distinct worker_id) from jobs_real where accepted_at >= p_from and accepted_at < p_to and worker_id is not null),
    'approved', (select count(*) from workers_real where approved),
    'online_hours', (select round(coalesce(sum(h), 0)) from ol),
    'online_workers', (select count(distinct worker_id) from ol),
    'stopped', (select count(*) from lastopen where m >= p_from - interval '30 days' and m < p_to - interval '30 days'))
$function$;

-- Who they are counts real people only too (it showed 33 workers against 31 everywhere else). Applied live by
-- rewriting the one line in place; the rest of admin_users_who is unchanged.
do $$ declare d text := pg_get_functiondef('public.admin_users_who'::regproc);
begin
  if position('profiles_real' in d) = 0 then
    d := replace(d, 'from public.user_facts() f where f.created_at < p_to', 'from public.user_facts() f where f.created_at < p_to and f.id in (select id from public.profiles_real)');
    execute d;
  end if;
end $$;
