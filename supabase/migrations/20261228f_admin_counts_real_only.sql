-- Admin numbers count real people only (Grant, 28 Dec): the console said 35 users, which included the test accounts
-- (review@mahiman.app, admin+worker). Three views hold only real accounts and their jobs, and the dashboard and
-- Users report functions read from them. Lists where accounts are managed (People, user rows) still show everyone.

create or replace view public.profiles_real with (security_invoker = true) as
  select * from public.profiles where not coalesce(is_test, false);
create or replace view public.workers_real with (security_invoker = true) as
  select w.* from public.workers w join public.profiles p on p.id = w.id where not coalesce(p.is_test, false);
create or replace view public.jobs_real with (security_invoker = true) as
  select j.* from public.jobs j join public.profiles p on p.id = j.customer_id where not coalesce(p.is_test, false);
revoke all on public.profiles_real, public.workers_real, public.jobs_real from anon, authenticated;

-- Point each report at the real-only views: "from/join profiles|workers|jobs" becomes the _real view.
do $$
declare f record; def text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_overview', 'admin_period', 'admin_users_report', 'users_kpis', 'admin_users_usage', 'admin_users_who')
  loop
    def := pg_get_functiondef(f.oid);
    def := regexp_replace(def, '\m(from|join)\s+(public\.)?(profiles|workers|jobs)\M(?!_)', '\1 \3_real', 'gi');
    execute def;
  end loop;
end $$;
