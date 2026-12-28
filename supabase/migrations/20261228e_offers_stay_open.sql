-- Offers stay until the customer chooses (Grant, 28 Dec). A worker who says they're available stays on the customer's
-- list until the customer picks someone, the job closes, or the worker withdraws. No 15-minute timer.
-- A helper job (not a trade job) is open for 24 hours at most from when it went out: replies are open that whole time
-- (up to the job's reply cap), and if nobody is chosen by then it closes and the customer is told (quote_windows).
-- Trade quotes are unchanged.

-- 1. Helper jobs: replies and choosing both end 24 hours after the job went out, however the windows were set.
create or replace function public.helper_job_window() returns trigger
language plpgsql set search_path = public as $$
begin
  if not coalesce(new.trade, false) and new.searching_at is not null then
    new.decide_by := new.searching_at + interval '24 hours';
    new.closes_at := new.decide_by;
  end if;
  return new;
end $$;
drop trigger if exists helper_job_window on public.jobs;
create trigger helper_job_window before insert or update of closes_at, decide_by, searching_at, trade on public.jobs
  for each row execute function public.helper_job_window();

-- 2. A helper offer lasts as long as the job does.
create or replace function public.offer_job(p_job uuid, p_eta_minutes integer default null::integer, p_price_cents integer default null::integer, p_included text default null::text, p_can_come_at timestamp with time zone default null::timestamp with time zone)
returns timestamp with time zone
language plpgsql security definer set search_path = public as $function$
declare w workers; j jobs; v_exp timestamptz := now() + interval '15 minutes'; o job_offers; v_qbcc int;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  if public.provider_owing(w.id) >= public.setting_int('provider_block_owing_cents', 5000) then
    raise exception 'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep taking jobs.', public.money_txt(public.provider_owing(w.id));
  end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'searching' then raise exception 'This job has been taken'; end if;
  if j.quote_cap is not null then
    if j.closes_at is not null and j.closes_at < now()
       and not exists (select 1 from job_offers x where x.job_id = j.id and x.worker_id = w.id and x.status = 'pending' and x.expires_at > now()) then
      raise exception 'Replies have closed for this job'; end if;
    if public.replies_in(j.id, w.id) >= j.quote_cap then raise exception 'This job has all the replies it can take'; end if;
  end if;
  if j.trade then
    if w.business_kind is null or coalesce(w.business_address, '') = '' or coalesce(w.business_email, '') = '' then raise exception 'Finish your business profile to quote on this job'; end if;
    if coalesce(trim(w.business_name), '') = '' then raise exception 'Add your business name to quote on this job'; end if;
    if coalesce(w.abn, '') = '' then raise exception 'Add your ABN to quote on this job'; end if;
    if w.insurance_expiry is null or w.insurance_expiry < current_date then raise exception 'Add your public liability insurance to quote on this job'; end if;
    if p_price_cents > public.setting_int('qbcc_over_cents', 330000)
       and exists (select 1 from skills k where k.id = any(j.skill_ids) and k.qbcc_over) then
      select id into v_qbcc from credential_types where name = 'QBCC licence';
      if v_qbcc is null or not public.has_credential(w.id, v_qbcc) then
        raise exception 'Quotes over $% need a QBCC licence', to_char(public.setting_int('qbcc_over_cents', 330000) / 100, 'FM9,999,999');
      end if;
    end if;
  end if;
  if not public.worker_eligible(w, j) or public.blocked_between(w.id, j.customer_id) then raise exception '%', public.offer_block_reason(w, j); end if;
  if not j.trade then
    if public.plus_needed(w.id, j) then raise exception 'PLUS_NEEDED: Jobs of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000)); end if;
    if exists (select 1 from jobs where worker_id = w.id and status in ('accepted','in_progress')) then raise exception 'Finish your current job first'; end if;
    if p_eta_minutes is null or p_eta_minutes not between 5 and 240 then raise exception 'Select when you can be there'; end if;
    -- Until the customer chooses or the job closes: the job's own end, 24 hours from when it went out.
    v_exp := greatest(coalesce(j.decide_by, coalesce(j.searching_at, now()) + interval '24 hours'), now() + interval '15 minutes');
    insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at)
    values (p_job, w.id, p_eta_minutes, 'pending', now(), v_exp)
    on conflict (job_id, worker_id) do update set eta_minutes = excluded.eta_minutes, status = 'pending', created_at = now(), expires_at = v_exp;
    return v_exp;
  end if;
  if p_price_cents is null or p_price_cents < 2000 or p_price_cents > 5000000 then raise exception 'Add your price'; end if;
  if p_can_come_at is null or p_can_come_at < now() - interval '5 minutes' or p_can_come_at > now() + interval '14 days' then raise exception 'Select when you can come'; end if;
  select * into o from job_offers where job_id = p_job and worker_id = w.id;
  if not (found and o.status = 'pending' and o.price_cents is not null and o.expires_at > now()) and not public.trade_open_to(w, j) then
    if not public.is_tradie(w.id) then raise exception 'Join as a tradie first'; end if;
    if not exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(j.skill_ids)) then
      raise exception 'Add this trade to your trades to quote'; end if;
    if not public.is_premium(w.id) and not public.trade_standard_open(j) then raise exception 'This job opens to you soon'; end if;
    raise exception 'This job has all the quotes it can take for now';
  end if;
  v_exp := now() + make_interval(hours => public.setting_int('trade_quiet_hours', 48));
  insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at, price_cents, included, can_come_at, credit_used, credit_back_at)
  values (p_job, w.id, 60, 'pending', now(), v_exp, p_price_cents, nullif(left(trim(coalesce(p_included, '')), 200), ''), p_can_come_at, false, null)
  on conflict (job_id, worker_id) do update set status = 'pending', created_at = now(), expires_at = excluded.expires_at,
    price_cents = excluded.price_cents, included = excluded.included, can_come_at = excluded.can_come_at, credit_used = false, credit_back_at = null;
  return v_exp;
end $function$;

-- 3. Helper jobs open now get the 24-hour window, and the people already waiting on them stay on the list
--    until it ends (this brings back offers the old 15-minute timer dropped).
update public.jobs set decide_by = searching_at + interval '24 hours'
where status = 'searching' and not coalesce(trade, false) and searching_at is not null;
update public.job_offers o set expires_at = j.decide_by
from public.jobs j
where j.id = o.job_id and j.status = 'searching' and not coalesce(j.trade, false) and o.status = 'pending' and j.decide_by > now();
