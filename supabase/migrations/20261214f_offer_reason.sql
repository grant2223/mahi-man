-- Saying "I'm available" on a job they can't take now says why, so a worker always knows the one thing to fix.
create or replace function public.offer_block_reason(w workers, j jobs) returns text
language sql stable security definer set search_path to 'public' as $$
  select case
    when public.blocked_between(w.id, j.customer_id) then 'This job is not available to you'
    when not w.approved and not exists (select 1 from worker_job_types t where t.worker_id = w.id)
      then 'Pick the jobs you do first. Go to Profile, then Your skills.'
    when not w.approved then 'Finish setting up to say you''re available'
    when not (w.id = any(j.invited)) and not exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
      then 'Add this kind of job to your skills to say you''re available'
    when not (w.id = any(j.invited)) and not w.online and not j.trade then 'Go online to say you''re available'
    else 'This job is not available to you'
  end
$$;

do $m$
declare d text;
begin
  d := pg_get_functiondef('public.offer_job'::regproc);
  if position($x$raise exception 'This job is not available to you'; end if;$x$ in d) = 0 then raise exception 'offer_job changed'; end if;
  d := replace(d, $x$raise exception 'This job is not available to you'; end if;$x$, $x$raise exception '%', public.offer_block_reason(w, j); end if;$x$);
  execute d;
end $m$;
