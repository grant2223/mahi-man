-- Messages: a conversation about a quote (customer and tradie, before anyone is selected) shows in both inboxes.
-- Before, only booked jobs were listed, so a tradie never saw the customer's question and couldn't reply.
-- Each row now says which thread it is (thread_worker): one job can have a thread with each tradie who quoted.
drop function if exists public.my_threads();
create function public.my_threads()
returns table(job_id uuid, thread_worker uuid, title text, status text, start_at timestamptz, other_id uuid, other_name text, other_photo text,
              last_body text, last_at timestamptz, last_from_me boolean, unread bigint)
language sql stable security definer set search_path to 'public' as $$
  with t as (
    -- Booked jobs: the customer and the booked worker.
    select j.id job, j.worker_id tw, j.accepted_at at0 from jobs j
    where j.worker_id is not null and (j.customer_id = auth.uid() or j.worker_id = auth.uid())
    union
    -- Quotes still open: each tradie the customer has written to (the tradie can only reply once the customer writes first).
    select distinct m.job_id, m.thread_worker, null::timestamptz from messages m join jobs j on j.id = m.job_id
    where j.worker_id is null and m.thread_worker is not null and (j.customer_id = auth.uid() or m.thread_worker = auth.uid())
  )
  select j.id, t.tw, coalesce(j.title, jt.name), j.status::text, j.start_at, o.id,
         coalesce(
           case when j.customer_id = auth.uid()
                then (select nullif(trim(w.business_name), '') from workers w where w.id = t.tw)
                else (select nullif(trim(b.name), '') from public.business_account_of(j.customer_id) b where b.id is not null) end,
           split_part(o.full_name,' ',1) || coalesce(' ' || left(nullif(split_part(o.full_name,' ',2),''),1) || '.', '')),
         o.photo_path,
         lm.body, lm.created_at, lm.sender_id = auth.uid(),
         (select count(*) from messages m where m.job_id = j.id and m.thread_worker = t.tw and m.sender_id <> auth.uid()
            and m.created_at > coalesce((select r.last_read_at from message_reads r where r.job_id = j.id and r.user_id = auth.uid()), '-infinity'))
  from t
  join jobs j on j.id = t.job
  join job_types jt on jt.id = j.job_type_id
  join profiles o on o.id = case when j.customer_id = auth.uid() then t.tw else j.customer_id end
  left join lateral (select body, created_at, sender_id from messages m where m.job_id = j.id and m.thread_worker = t.tw order by created_at desc limit 1) lm on true
  order by coalesce(lm.created_at, t.at0) desc nulls last
$$;
grant execute on function public.my_threads() to authenticated;

-- A trade job has no price (businesses quote it), so its alert says "New job to quote", never "New job near you, $0".
create or replace function public.notify_new_job(j jobs)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare w workers; v_cat text; v_sub text; v_plus boolean := public.is_plus(j.customer_id);
begin
  select coalesce(c.name, 'Job') into v_cat from job_types jt left join categories c on c.id = jt.category_id where jt.id = j.job_type_id;
  select name into v_sub from suburbs where id = j.suburb_id;
  for w in select * from workers x where (x.id = any(j.invited) or (j.trade and public.is_tradie(x.id)) or x.online)
             and x.approved and not x.suspended and x.id <> j.customer_id loop
    if public.worker_eligible(w, j) and public.trade_open_to(w, j) and not public.blocked_between(w.id, j.customer_id)
       and not exists (select 1 from job_offers o where o.job_id = j.id and o.worker_id = w.id)
       and not exists (select 1 from job_passes x where x.worker_id = w.id and x.job_id = j.id)
       and not exists (select 1 from job_alerted a where a.job_id = j.id and a.worker_id = w.id) then
      insert into job_alerted(job_id, worker_id) values (j.id, w.id) on conflict do nothing;
      perform public.notify(w.id,
        case when j.trade then 'New job to quote'
             when w.id = any(j.invited) then format('%s sent you a job, %s', public.first_name(j.customer_id), public.price_words(j.price_unit, j.price_cents, j.unit_price_cents))
             else format('New job near you, %s', public.price_words(j.price_unit, j.price_cents, j.unit_price_cents)) end,
        format('%s. %s, %s.', coalesce(j.title, v_cat), v_sub,
          case when j.asap then case when j.trade then 'wanted today' else 'as soon as possible' end else to_char(j.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end),
        case when j.trade then '/work?trade=feed' else '/work' end, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
    end if;
  end loop;
end $function$;

-- A message alert opens the conversation itself (job and thread), for quotes as well as booked jobs.
create or replace function public.messages_push()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare j jobs; v_to uuid;
begin
  select * into j from jobs where id = new.job_id;
  v_to := case when new.sender_id = j.customer_id then new.thread_worker else j.customer_id end;
  if v_to is not null then
    perform public.notify(v_to, public.first_name(new.sender_id), case when new.photo_path is not null then 'Sent a photo' else left(new.body, 180) end,
      '/messages/' || j.id || coalesce('/' || new.thread_worker, ''),
      null, jsonb_build_object('kind', 'messages', 'job', j.id, 'thread', new.thread_worker));
  end if;
  return null;
end $function$;
