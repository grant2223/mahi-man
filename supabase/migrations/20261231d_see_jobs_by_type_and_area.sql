-- Workers see every job that matches their type of work and area (31 Dec, Grant). Licence, bank details, ID check,
-- vehicle, insurance, credentials and ABN no longer hide a job: they only stop the worker taking it, and the reason
-- says exactly what to add. Only the type of work, the area, the customer's women-only choice, blocks between the two
-- people and test-vs-real accounts decide who sees a job.

create or replace function public.worker_sees_job(w workers, j jobs)
 returns boolean language sql stable security definer set search_path to 'public' as $function$
  select
   (public.is_admin_id(w.id) and w.approved and not w.suspended and j.customer_id <> w.id
      and public.is_test(w.id) = public.is_test(j.customer_id))
   or (
    w.approved and not w.suspended and not w.needs_review and w.base_suburb_id is not null and j.customer_id <> w.id
    and public.is_test(w.id) = public.is_test(j.customer_id)
    and (not j.women_only or exists (select 1 from profiles p where p.id = w.id and p.gender = 'woman'))
    and case
      when w.id = any(j.invited) then true
      else (w.online or j.trade)
        and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
        and (km_between(w.base_suburb_id, j.suburb_id) <=
              case when j.boosted or j.searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
                   then greatest(w.radius_km, least(w.radius_km * 2, setting_int('widen_max_km', 50)))
                   else w.radius_km end
             or exists (select 1 from worker_extra_suburbs x where x.worker_id = w.id and x.suburb_id = j.suburb_id))
    end)
$function$;
grant execute on function public.worker_sees_job(workers, jobs) to authenticated, service_role;

create or replace function pg_temp.swap(p_fn regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if strpos(d, p_old) = 0 then raise exception 'swap: % does not contain: %', p_fn, p_old; end if;
  execute replace(d, p_old, p_new);
end $$;

-- Who sees a job and who is alerted: type of work and area only.
select pg_temp.swap('public.available_jobs()', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.open_offers()', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.can_see_job(uuid)', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.jobs_if_online()', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.notify_new_job(jobs)', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.worker_home()', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');
select pg_temp.swap('public.locked_best_jobs()', 'public.worker_eligible(w, j)', 'public.worker_sees_job(w, j)');

-- Taking the job still needs everything. The reason names what to add.
create or replace function public.offer_block_reason(w workers, j jobs)
 returns text language sql stable security definer set search_path to 'public' as $function$
  select case
    when public.blocked_between(w.id, j.customer_id) then 'This job is not available to you'
    when not w.approved and not exists (select 1 from worker_job_types t where t.worker_id = w.id)
      then 'Pick the jobs you do first. Go to Profile, then Your skills.'
    when not w.approved then 'Finish setting up to say you''re available'
    when not (w.id = any(j.invited)) and not exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
      then 'Add this kind of job to your skills to say you''re available'
    when not (w.id = any(j.invited)) and not w.online and not j.trade then 'Go online to say you''re available'
    when exists (select 1 from jsonb_array_elements(public.job_missing(w, j)) x where x->>'key' <> 'area') then
      (select case when count(*) = 1 then 'To take this job, add ' || string_agg(lbl, '') || ' in Profile.'
                   else 'To take this job, add these in Profile: ' || string_agg(lbl, ', ' order by srt) || '.' end
       from (select x->>'sort' srt, lower(left(x->>'label', 1)) || substr(x->>'label', 2) lbl
             from jsonb_array_elements(public.job_missing(w, j)) x where x->>'key' <> 'area') m)
    else 'This job is not available to you'
  end
$function$;

select pg_temp.swap('public.accept_job(uuid)',
  $q$if not public.worker_eligible(w, j) then raise exception 'This job is not available to you'; end if;$q$,
  $q$if not public.worker_eligible(w, j) then raise exception '%', public.offer_block_reason(w, j); end if;$q$);
select pg_temp.swap('public.accept_job(uuid,integer)',
  $q$if not public.worker_eligible(w, j) then raise exception 'This job is not available to you'; end if;$q$,
  $q$if not public.worker_eligible(w, j) then raise exception '%', public.offer_block_reason(w, j); end if;$q$);
