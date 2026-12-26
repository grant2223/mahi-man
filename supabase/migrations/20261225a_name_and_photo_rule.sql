-- A real person on every job (Grant, 24 Dec 2026): nobody posts, takes or offers on a job without a name and a photo
-- on their account. Checked here in the database, so no old app version or direct call gets around it.
-- Businesses (console, Mahi Man Biz) are left out: their page carries the business, not a face.
-- Only a person's own changes are checked, so staff and the system can still edit jobs.

create or replace function public.has_basics(p_user uuid)
 returns boolean language sql stable security definer set search_path to 'public'
as $f$
  select public.is_business(p_user)
      or exists (select 1 from profiles p where p.id = p_user and coalesce(trim(p.first_name), '') <> '' and p.photo_path is not null)
$f$;
revoke execute on function public.has_basics(uuid) from public, anon, authenticated;

-- Posting a job, or taking one (accept_job sets the worker on the job).
create or replace function public.basics_job_guard()
 returns trigger language plpgsql security definer set search_path to 'public'
as $f$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' and auth.uid() = new.customer_id and not public.has_basics(new.customer_id) then
    raise exception 'Add your name and a photo of you first. Go to Profile, then Account.';
  end if;
  if tg_op = 'UPDATE' and new.worker_id is distinct from old.worker_id and auth.uid() = new.worker_id and not public.has_basics(new.worker_id) then
    raise exception 'Add your name and a photo of you first. Go to Profile, then Account.';
  end if;
  return new;
end $f$;
drop trigger if exists basics_job_guard on jobs;
create trigger basics_job_guard before insert or update of worker_id on jobs for each row execute function public.basics_job_guard();

-- Offering on a job.
create or replace function public.basics_offer_guard()
 returns trigger language plpgsql security definer set search_path to 'public'
as $f$
begin
  if auth.uid() is not null and auth.uid() = new.worker_id and not public.has_basics(new.worker_id) then
    raise exception 'Add your name and a photo of you first. Go to Profile, then Account.';
  end if;
  return new;
end $f$;
drop trigger if exists basics_offer_guard on job_offers;
create trigger basics_offer_guard before insert on job_offers for each row execute function public.basics_offer_guard();

-- Unfinished accounts are deleted after 7 days: no name or no photo, never had a job, not staff, not a test account,
-- not a business. The same steps as deleting an account by hand (purge_user, then the login).
-- Accounts from before the app asked for a photo count their 7 days from 'unfinished_count_from' (1 Jan 2027),
-- so nobody is deleted before the new app has asked them. Editable in the settings table.
insert into settings(key, value) values ('unfinished_count_from', '2027-01-01') on conflict (key) do nothing;
create or replace function public.delete_unfinished_accounts()
 returns integer language plpgsql security definer set search_path to 'public'
as $f$
declare r record; n integer := 0;
begin
  for r in
    select p.id from profiles p join auth.users u on u.id = p.id
    where (coalesce(trim(p.first_name), '') = '' or p.photo_path is null)
      and greatest(u.created_at, coalesce((select value from settings where key = 'unfinished_count_from'), '2027-01-01')::timestamptz) < now() - interval '7 days'
      and not coalesce(p.is_admin, false) and not coalesce(p.is_test, false)
      and not public.is_business(p.id)
      and not exists (select 1 from jobs j where j.customer_id = p.id or j.worker_id = p.id)
      and not exists (select 1 from job_offers o where o.worker_id = p.id)
  loop
    perform public.purge_user(r.id);
    delete from auth.users where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke execute on function public.delete_unfinished_accounts() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'delete-unfinished-accounts';
select cron.schedule('delete-unfinished-accounts', '40 17 * * *', $c$select public.delete_unfinished_accounts()$c$);
