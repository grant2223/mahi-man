-- Staff alerts never appear in the phone app (30 Dec, Grant). "No worker can take a job" is gone: those jobs show in
-- admin's Jobs list. The alerts table and the push queue refuse any staff alert, so none can reach the app.
create or replace function public.widen_searches()
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare j jobs; n int;
begin
  for j in select * from jobs where status = 'searching' and not widened_notified
             and searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
             and not exists (select 1 from job_offers o where o.job_id = jobs.id and o.status = 'pending' and o.expires_at > now())
           for update skip locked loop
    update jobs set widened_notified = true where id = j.id returning * into j;
    perform public.notify_new_job(j);
    select count(*) into n from workers w where public.worker_eligible(w, j);
    if n > 0 then
      perform public.notify(j.customer_id, 'Workers alerted', 'Nobody had offered yet, so every worker in range, near and further out, has been sent your job.', '/job/' || j.id, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
    end if;
  end loop;
end $function$;

create or replace function public.alerts_no_staff_links()
 returns trigger language plpgsql set search_path to 'public' as $function$
begin
  -- A staff alert is never stored for the app: it is dropped (staff get these by email).
  if new.url ilike 'https://admin.%' or new.url like '/admin%' or new.url like '/console%' or new.url ilike '%mahiman.app/console%' then
    return null;
  end if;
  return new;
end $function$;

delete from public.alerts where url ilike 'https://admin.%' or url like '/admin%' or url like '/console%' or url ilike '%mahiman.app/console%';

-- Same block on push notifications: a staff alert never becomes a phone push.
drop trigger if exists push_no_staff_links on public.push_queue;
create trigger push_no_staff_links before insert or update of url on public.push_queue
  for each row execute function public.alerts_no_staff_links();
delete from public.push_queue where url ilike 'https://admin.%' or url like '/admin%' or url like '/console%' or url ilike '%mahiman.app/console%';
