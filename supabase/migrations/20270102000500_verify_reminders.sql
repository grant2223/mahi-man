-- Get-verified reminders (Grant, 2 Jan 2027: "the sooner the better"), added to the welcome email run.
create or replace function public.welcome_queue() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; m int := 0; r int := 0; local timestamp := now() at time zone 'Australia/Brisbane';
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
  -- Get-verified reminders for workers who haven't sent their ID (pending means we're already checking it):
  -- the first 3 hours after email 1, the second 2 days after it. Then no more.
  insert into email_queue (to_email, kind, data)
  select em, 'verify_reminder', public.weekly_data(id) || jsonb_build_object('side', 'work', 'welcome', '{}'::jsonb, 'n', k)
  from (select p.id, public.email_of(p.id) em, k,
          (select min(q.created_at) from email_queue q where q.to_email = public.email_of(p.id) and q.kind = 'welcome') sent1
        from profiles_real p cross join (values (1), (2)) v(k)
        where p.is_worker and coalesce(p.id_status, '') not in ('verified', 'pending') and not coalesce(p.suspended, false)
          and p.id <> '3f040ee0-9cb0-48d1-9ed3-73b76aee3752') x
  where sent1 is not null and sent1 < now() - case when k = 1 then interval '3 hours' else interval '2 days' end
    and not exists (select 1 from email_queue q where q.to_email = x.em and q.kind = 'verify_reminder' and q.data->>'n' = x.k::text)
    -- never both on one run: reminder 2 waits until reminder 1 has gone
    and (k = 1 or exists (select 1 from email_queue q where q.to_email = x.em and q.kind = 'verify_reminder' and q.data->>'n' = '1'));
  get diagnostics r = row_count;
  return n + m + r;
end $$;
revoke all on function public.welcome_queue() from public, anon, authenticated;
