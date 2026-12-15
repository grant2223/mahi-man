-- Customers and workers (Grant, 16 Dec 2026): jobs of $99 or less are free; jobs of $100 or more are for Plus members.
-- The same for both sides: a customer needs Plus to post one, a worker needs Plus to take one. Business accounts count
-- as Plus. Trade jobs are left out: tradies pay for leads instead. Off until Grant switches it on in Admin.

insert into settings(key, value) values ('plus_rule_on', 'off'), ('plus_from_cents', '10000')
on conflict (key) do nothing;

-- For the apps: is the rule on, and from what price.
create or replace function public.plus_rule()
 returns jsonb language sql stable security definer set search_path to 'public'
as $f$ select jsonb_build_object('on', coalesce((select value from settings where key = 'plus_rule_on'), 'off') = 'on',
                                 'from', public.setting_int('plus_from_cents', 10000),
                                 'year', public.setting_int('plus_year_cents', 9900)) $f$;
grant execute on function public.plus_rule() to anon, authenticated;

-- Does this person need Plus for this job?
create or replace function public.plus_needed(p_user uuid, j jobs)
 returns boolean language sql stable security definer set search_path to 'public'
as $f$
  select coalesce((select value from settings where key = 'plus_rule_on'), 'off') = 'on'
     and not coalesce(j.trade, false)
     and coalesce(j.price_cents, 0) >= public.setting_int('plus_from_cents', 10000)
     and not (public.is_plus(p_user) or public.is_business(p_user))
$f$;
revoke execute on function public.plus_needed(uuid, jobs) from public, anon, authenticated;

-- Customers: posting a job of $100 or more, or raising one to $100 or more, needs Plus. Only their own changes are checked,
-- so staff and the system can still edit a job.
create or replace function public.plus_job_guard()
 returns trigger language plpgsql security definer set search_path to 'public'
as $f$
begin
  if auth.uid() is not null and auth.uid() = new.customer_id
     and (tg_op = 'INSERT' or new.price_cents is distinct from old.price_cents)
     and public.plus_needed(new.customer_id, new) then
    raise exception 'PLUS_NEEDED: Jobs of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000));
  end if;
  return new;
end $f$;
drop trigger if exists plus_job_guard on jobs;
create trigger plus_job_guard before insert or update of price_cents on jobs for each row execute function public.plus_job_guard();

-- Workers: taking or offering on a job of $100 or more needs Plus.
do $m$
declare d text; n text; r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = 'accept_job' loop
    d := pg_get_functiondef(r.oid);
    n := replace(d, $a$  if not public.worker_eligible(w, j) then raise exception 'This job is not available to you'; end if;$a$,
                    $a$  if not public.worker_eligible(w, j) then raise exception 'This job is not available to you'; end if;
  if public.plus_needed(w.id, j) then raise exception 'PLUS_NEEDED: Jobs of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000)); end if;$a$);
    if n = d then raise exception 'accept_job: patch point not found'; end if;
    execute n;
  end loop;

  d := pg_get_functiondef('public.offer_job(uuid, integer, integer, text, timestamp with time zone)'::regprocedure);
  n := replace(d, $a$  if not j.trade then
    if exists (select 1 from jobs where worker_id = w.id and status in ('accepted','in_progress')) then raise exception 'Finish your current job first'; end if;$a$,
                  $a$  if not j.trade then
    if public.plus_needed(w.id, j) then raise exception 'PLUS_NEEDED: Jobs of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000)); end if;
    if exists (select 1 from jobs where worker_id = w.id and status in ('accepted','in_progress')) then raise exception 'Finish your current job first'; end if;$a$);
  if n = d then raise exception 'offer_job: patch point not found'; end if;
  execute n;

  -- The job list says which jobs need Plus, so the card can say so before they tap.
  d := pg_get_functiondef('public.available_jobs_v2()'::regprocedure);
  n := replace(d, $a$    'business_name',$a$, $a$    'plus_needed', public.plus_needed(auth.uid(), j),
    'business_name',$a$);
  if n = d then raise exception 'available_jobs_v2: patch point not found'; end if;
  execute n;
end $m$;
