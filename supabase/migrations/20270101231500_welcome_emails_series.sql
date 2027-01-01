-- Welcome emails (Grant, 1 Jan 2027). Customers get the customer welcome. Workers get email 1 (welcome and get set up)
-- on sign-up, and email 2 (you're ready for work) once their ID is verified; already-verified workers get email 2 only.
-- Runs every 15 minutes from 9am Saturday 2 Jan 2027 (Brisbane), only between 8am and 8pm so nobody gets one overnight.
-- Each person gets each email once. Test accounts, suspended accounts and Grant are left out.
create or replace function public.welcome_queue() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; m int := 0; local timestamp := now() at time zone 'Australia/Brisbane';
begin
  if local < '2027-01-02 09:00' or extract(hour from local) < 8 or extract(hour from local) >= 20 then return 0; end if;
  with who as (
    select p.id, p.is_worker, public.email_of(p.id) em, (p.is_worker and p.id_status = 'verified') ready
    from profiles_real p
    where p.id <> '3f040ee0-9cb0-48d1-9ed3-73b76aee3752' and not coalesce(p.suspended, false)
      and p.created_at < now() - interval '15 minutes' and public.email_of(p.id) is not null
      and not exists (select 1 from email_queue q where q.to_email = public.email_of(p.id) and q.kind in ('welcome', 'welcome_ready')))
  insert into email_queue (to_email, kind, data)
  select em, case when ready then 'welcome_ready' else 'welcome' end,
    public.weekly_data(id) || jsonb_build_object('side', case when is_worker then 'work' else 'help' end, 'welcome', '{}'::jsonb)
  from who;
  get diagnostics n = row_count;
  insert into email_queue (to_email, kind, data)
  select public.email_of(p.id), 'welcome_ready', public.weekly_data(p.id) || jsonb_build_object('side', 'work', 'welcome', '{}'::jsonb)
  from profiles_real p
  where p.is_worker and p.id_status = 'verified' and not coalesce(p.suspended, false) and p.id <> '3f040ee0-9cb0-48d1-9ed3-73b76aee3752'
    and exists (select 1 from email_queue q where q.to_email = public.email_of(p.id) and q.kind = 'welcome' and q.created_at < now() - interval '15 minutes')
    and not exists (select 1 from email_queue q where q.to_email = public.email_of(p.id) and q.kind = 'welcome_ready');
  get diagnostics m = row_count;
  return n + m;
end $$;
revoke all on function public.welcome_queue() from public, anon, authenticated;
select cron.schedule('welcome-emails', '*/15 * * * *', 'select public.welcome_queue()');
