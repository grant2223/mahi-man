-- "No one available yet" (31 Dec, Grant approved the wording). When a job is posted and nobody on Mahi Man could take
-- it (no worker or local business with that kind of work in range, online or not), the customer gets one message.
-- The job is marked so admin's Jobs list shows "No one can do this yet" and the team reaches out to local providers.
-- Invited jobs are skipped (the customer chose someone). One message per job.

create table if not exists public.job_no_helpers (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  told_at timestamptz not null default now()
);
alter table public.job_no_helpers enable row level security;
drop policy if exists job_no_helpers_admin on public.job_no_helpers;
create policy job_no_helpers_admin on public.job_no_helpers for select using (public.is_admin_id(auth.uid()));
grant select on public.job_no_helpers to authenticated;

-- Could anyone on the platform do this job? Same rules as job alerts, but counting workers who are offline right now.
-- The owner's admin account (which sees every job) doesn't count. How the job is paid doesn't count either: a worker
-- who does this work nearby but hasn't added bank details yet still does this type of work in the area.
create or replace function public.job_could_be_done(j jobs)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare w workers;
begin
  j.pay_method := null;
  for w in select * from workers x where x.approved and not x.suspended and x.id <> j.customer_id
             and not public.is_admin_id(x.id) loop
    w.online := true;
    if public.worker_eligible(w, j) and public.trade_open_to(w, j) and not public.blocked_between(w.id, j.customer_id) then
      return true;
    end if;
  end loop;
  return false;
end $function$;

create or replace function public.tell_no_helpers(j jobs)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if j.status <> 'searching' or cardinality(coalesce(j.invited, '{}')) > 0 then return; end if;
  if public.job_could_be_done(j) then return; end if;
  insert into job_no_helpers(job_id) values (j.id) on conflict do nothing;
  if not found then return; end if;
  perform public.notify(j.customer_id, 'Thanks for using Mahi Man',
    'Currently, no one is available in your area for this type of work. Our team has been notified and is reaching out to local providers.',
    '/job/' || j.id, null, jsonb_build_object('job', j.id, 'app', 'mahiman', 'email', 'Your job'));
exception when others then
  -- Never stop a job from being posted because of this message.
  raise warning 'tell_no_helpers % failed: %', j.id, sqlerrm;
end $function$;

create or replace function pg_temp.swap(p_fn regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if strpos(d, p_old) = 0 then raise exception 'swap: % does not contain: %', p_fn, p_old; end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.swap('public.jobs_push()',
  $q$    perform public.notify_new_job(new);
  end if;$q$,
  $q$    perform public.notify_new_job(new);
    perform public.tell_no_helpers(new);
  end if;$q$);
