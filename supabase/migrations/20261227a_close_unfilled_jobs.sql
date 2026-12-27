-- A job nobody has taken 48 hours after it went up closes on its own (Grant, 27 Dec 2026).
-- It goes to cancelled, by 'expired', so it leaves Waiting for a worker in admin and every worker's list.
-- Replies still waiting are marked lost. The customer is told and can post it again.
create or replace function public.close_unfilled_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare j jobs; n int := 0; booked int;
begin
  for j in
    select * from jobs
    where status = 'searching' and worker_id is null
      and coalesce(searching_at, created_at) < now() - interval '48 hours'
    for update skip locked
  loop
    update jobs set status = 'cancelled', cancelled_at = now(), cancelled_by = 'expired',
      cancel_reason = 'Nobody took it within 48 hours.'
    where id = j.id;
    update job_offers set status = 'lost' where job_id = j.id and status = 'pending';
    select count(*) into booked from jobs where team_id = j.id and public.team_live(status);
    perform public.notify(j.customer_id,
      case when booked > 0 then 'The rest of your team wasn''t filled' else 'Nobody took your job' end,
      format('%s closed after 48 hours. Post it again any time.', coalesce(j.title, 'Your job')),
      '/job/' || j.id, null, jsonb_build_object('job', j.id));
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.close_unfilled_jobs() from public, anon, authenticated;

select cron.schedule('close-unfilled-jobs', '*/15 * * * *', 'select public.close_unfilled_jobs()');

-- Admin Cancellations leaves these out: nobody cancelled them (applied as cancellations_skip_expired).
do $$
declare d text := pg_get_functiondef('public.admin_cancellations()'::regprocedure);
begin
  if position('where j.status = ''cancelled'' and j.cancelled_at' in d) = 0 then raise exception 'pattern not found'; end if;
  execute replace(d, 'where j.status = ''cancelled'' and j.cancelled_at',
    'where j.status = ''cancelled'' and j.cancelled_by is distinct from ''expired'' and j.cancelled_at');
end $$;
