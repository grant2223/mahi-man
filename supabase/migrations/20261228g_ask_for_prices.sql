-- Ask for prices (Plus customers, 28 Dec 2026). A helper job can be posted with no price: each worker sends their own,
-- a fixed price or an hourly rate, with their arrival time, and the job takes the price of the person the customer selects.

alter table public.jobs add column if not exists ask_price boolean not null default false;
alter table public.job_offers add column if not exists price_unit text check (price_unit in ('fixed', 'hour'));

-- Posting: p_ask_price needs Plus (or a business account). The job is saved with no price (0) until someone is selected.
drop function if exists public.create_job(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric);
create function public.create_job(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamp with time zone, p_details text, p_media jsonb, p_price_cents integer DEFAULT NULL::integer, p_invited uuid[] DEFAULT '{}'::uuid[], p_open_after_minutes integer DEFAULT NULL::integer, p_included text[] DEFAULT '{}'::text[], p_excluded text[] DEFAULT '{}'::text[], p_skills integer[] DEFAULT '{}'::integer[], p_budget_min_cents integer DEFAULT NULL::integer, p_budget_max_cents integer DEFAULT NULL::integer, p_pay_method text DEFAULT NULL::text, p_urgent boolean DEFAULT false, p_title text DEFAULT NULL::text, p_extra_categories integer[] DEFAULT '{}'::integer[], p_price_unit text DEFAULT 'fixed'::text, p_unit_price_cents integer DEFAULT NULL::integer, p_unit_qty numeric DEFAULT 1, p_ask_price boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare jt job_types; v_id uuid; v_fee integer; v_price integer; v_pilot boolean := public.pilot(); me profiles; m jsonb; i integer := 0;
        n_photo integer := 0; n_video integer := 0; v_inv uuid[] := coalesce(p_invited, '{}');
        v_inc text[]; v_exc text[]; v_sk int[]; v_trade boolean; v_title text; v_extra int[]; v_ask boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into me from profiles where id = auth.uid();
  if me.suspended then raise exception 'Your account is on hold. Contact support.'; end if;
  if public.customer_post_paused_until(me.id) is not null then
    raise exception 'You''ve cancelled % jobs in 30 days, so posting is paused until %.', public.customer_cancels_30(me.id),
      to_char(public.customer_post_paused_until(me.id) at time zone 'Australia/Brisbane', 'FMDay FMDD Mon, FMHH12:MI am');
  end if;
  if me.id_status not in ('verified', 'pending')
     and not me.id_exempt and now() > me.created_at + make_interval(hours => public.setting_int('verify_within_hours', 48)) then
    raise exception 'Verify your ID to keep booking.';
  end if;
  select * into jt from job_types where id = p_job_type and active;
  if not found then raise exception 'That job is not available'; end if;
  -- The other kinds of work in the job: real, active, not the main one, up to 3.
  select coalesce(array_agg(distinct c.id), '{}') into v_extra from categories c
   where c.id = any(coalesce(p_extra_categories, '{}')) and c.active and c.id is distinct from jt.category_id;
  if cardinality(v_extra) > 3 then raise exception 'Select up to 4 job types'; end if;
  select coalesce(array_agg(distinct k.id), '{}') into v_sk from skills k
   where k.id = any(coalesce(p_skills,'{}')) and k.kind = 'skill' and k.active and (k.category_id = jt.category_id or k.category_id = any(v_extra));
  if cardinality(v_sk) > 8 then raise exception 'Select up to 8 skills'; end if;
  v_trade := public.is_trade_skills(v_sk);
  v_ask := coalesce(p_ask_price, false) and not v_trade;
  if v_ask and not (public.is_plus(auth.uid()) or public.is_business(auth.uid())) then
    raise exception 'PLUS_NEEDED: Ask for prices comes with Plus.';
  end if;
  if p_pay_method is not null and p_pay_method not in ('cash','bank') then raise exception 'Select cash or bank transfer'; end if;
  if v_trade or v_ask then
    v_price := 0;
  elsif jt.custom_price then
    if p_price_cents is null then raise exception 'Set your price'; end if;
    if p_price_cents < jt.min_price_cents then raise exception 'The lowest price is $%', jt.min_price_cents / 100; end if;
    if p_price_cents > jt.max_price_cents then raise exception 'The highest price is $%', jt.max_price_cents / 100; end if;
    v_price := p_price_cents;
  else
    v_price := jt.price_cents;
  end if;
  if length(trim(coalesce(p_address,''))) < 3 then raise exception 'Add the street address'; end if;
  if length(trim(coalesce(p_details,''))) < 15 then raise exception 'Say exactly what you want done'; end if;
  select coalesce(array_agg(left(trim(x), 80)), '{}') into v_inc from unnest(coalesce(p_included,'{}')) x where trim(x) <> '';
  select coalesce(array_agg(left(trim(x), 80)), '{}') into v_exc from unnest(coalesce(p_excluded,'{}')) x where trim(x) <> '';
  if cardinality(v_inc) < 1 then raise exception 'Add at least one thing that needs doing'; end if;
  if cardinality(v_inc) > 12 or cardinality(v_exc) > 12 then raise exception 'Up to 12 items in each list'; end if;
  if not p_asap and (p_start_at < now() or p_start_at > now() + interval '5 days') then
    raise exception 'Select a time within the next 5 days';
  end if;
  if exists (select 1 from unnest(v_inv) x where not exists (
      select 1 from jobs pj where pj.customer_id = auth.uid() and pj.worker_id = x and pj.status in ('finished','confirmed'))
      and not exists (select 1 from saved_workers sw where sw.customer_id = auth.uid() and sw.worker_id = x)) then
    raise exception 'You can only send it to people who have worked for you or whose code you scanned';
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_media,'[]'::jsonb)) loop
    if split_part(m->>'path','/',1) <> auth.uid()::text then raise exception 'Upload the photos again'; end if;
    if m->>'kind' = 'photo' then n_photo := n_photo + 1; elsif m->>'kind' = 'video' then n_video := n_video + 1; else raise exception 'Unknown file'; end if;
  end loop;
  if n_photo < 1 then raise exception 'Add at least one photo of the job'; end if;
  if n_photo > 6 or n_video > 1 then raise exception 'Up to 6 photos and 1 video'; end if;
  -- The title workers see: the job's name ("Backyard clean-up"); without one, the skills picked ("Tip runs"); without those, the first line of what they wrote.
  v_title := nullif(left(trim(coalesce(p_title, '')), 60), '');
  if v_title is null then
    select string_agg(k.name, ', ' order by k.sort, k.name) into v_title from skills k where k.id = any(v_sk);
    v_title := coalesce(nullif(v_title, ''), public.job_title(p_details));
  end if;
  v_fee := case when v_pilot or v_trade then 0 else round(v_price * setting_int('fee_percent') / 100.0) end;
  insert into jobs(price_unit, unit_price_cents, unit_qty, customer_id, job_type_id, suburb_id, address, notes, details, title, asap, start_at, price_cents, fee_cents, status, searching_at, invited, open_at, included, excluded, skill_ids,
                   trade, budget_min_cents, budget_max_cents, pay_method, extra_categories, ask_price)
  values (case when not v_ask and coalesce(p_price_unit, 'fixed') in ('hour','day','visit') and p_unit_price_cents is not null then p_price_unit else 'fixed' end,
          case when not v_ask and coalesce(p_price_unit, 'fixed') in ('hour','day','visit') then p_unit_price_cents end,
          case when v_ask then 1 else greatest(least(coalesce(p_unit_qty, 1), 1000), 0.5) end,
          auth.uid(), p_job_type, p_suburb, trim(p_address), coalesce(p_notes,''), trim(p_details), v_title, p_asap,
          case when p_asap then now() else p_start_at end, v_price, v_fee,
          case when v_pilot or v_trade or public.fee_mode_now() = 'invoice' then 'searching'::job_status else 'awaiting_payment'::job_status end,
          case when v_pilot or v_trade or public.fee_mode_now() = 'invoice' then now() else null end,
          case when v_trade then '{}'::uuid[] else v_inv end,
          case when v_trade or cardinality(v_inv) = 0 then null  -- asap_opens
               when p_open_after_minutes is null then case when p_asap then now() + interval '10 minutes' end
               else now() + make_interval(mins => p_open_after_minutes) end,
          v_inc, v_exc, v_sk, v_trade,
          null, null,
          case when v_trade then null else p_pay_method end, v_extra, v_ask)
  returning id into v_id;
  for m in select * from jsonb_array_elements(coalesce(p_media,'[]'::jsonb)) loop
    insert into job_media(job_id, path, kind, sort) values (v_id, m->>'path', m->>'kind', i);
    i := i + 1;
  end loop;
  if p_urgent and not v_trade then perform public.apply_urgent(v_id); end if;
  return v_id;
end $function$;

-- Replying: on an ask-for-prices job the worker sends their price (at least $25), fixed or by the hour, with their arrival time.
-- A price of $100 or more needs Plus, the same rule as a $100 job.
drop function if exists public.offer_job(uuid, integer, integer, text, timestamptz);
create function public.offer_job(p_job uuid, p_eta_minutes integer DEFAULT NULL::integer, p_price_cents integer DEFAULT NULL::integer, p_included text DEFAULT NULL::text, p_can_come_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_price_unit text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    if j.ask_price then
      if p_price_cents is null or p_price_cents < 2500 then raise exception 'Your price needs to be $25 or more.'; end if;
      if p_price_cents > 5000000 then raise exception 'That price is too high.'; end if;
      if coalesce(p_price_unit, 'fixed') not in ('fixed', 'hour') then raise exception 'Pick a fixed price or an hourly rate.'; end if;
      if coalesce((select value from settings where key = 'plus_rule_on'), 'off') = 'on'
         and p_price_cents >= public.setting_int('plus_from_cents', 10000)
         and not (public.is_plus(w.id) or public.is_business(w.id)) then
        raise exception 'PLUS_NEEDED: Prices of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000));
      end if;
    elsif public.plus_needed(w.id, j) then raise exception 'PLUS_NEEDED: Jobs of % or more are for Plus members.', public.money_txt(public.setting_int('plus_from_cents', 10000)); end if;
    if exists (select 1 from jobs where worker_id = w.id and status in ('accepted','in_progress')) then raise exception 'Finish your current job first'; end if;
    if p_eta_minutes is null or p_eta_minutes not between 5 and 240 then raise exception 'Select when you can be there'; end if;
    v_exp := greatest(coalesce(j.decide_by, coalesce(j.searching_at, now()) + interval '24 hours'), now() + interval '15 minutes');
    insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at, price_cents, price_unit)
    values (p_job, w.id, p_eta_minutes, 'pending', now(), v_exp,
            case when j.ask_price then p_price_cents end, case when j.ask_price then coalesce(p_price_unit, 'fixed') end)
    on conflict (job_id, worker_id) do update set eta_minutes = excluded.eta_minutes, status = 'pending', created_at = now(), expires_at = v_exp,
      price_cents = excluded.price_cents, price_unit = excluded.price_unit;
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

-- Selecting: an ask-for-prices job takes the selected worker's price, fixed or as an hourly rate.
create or replace function public.choose_offer(p_job uuid, p_worker uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs; o job_offers;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found or j.status <> 'searching' then raise exception 'This job already has someone'; end if;
  if j.fee_status = 'due' then raise exception 'Pay the booking fee first'; end if;
  select * into o from job_offers where job_id = p_job and worker_id = p_worker for update;
  if not found or o.status <> 'pending' or o.expires_at <= now() then raise exception 'That offer has run out. Pick someone else.'; end if;
  if not j.trade and exists (select 1 from jobs where worker_id = p_worker and status in ('accepted','in_progress') and not trade) then
    raise exception 'They have just taken another job. Pick someone else.';
  end if;
  update jobs set worker_id = p_worker, status = 'accepted', accepted_at = now(),
    price_cents = case when j.trade or (j.ask_price and o.price_cents is not null) then o.price_cents else price_cents end,
    price_unit = case when j.ask_price and o.price_cents is not null then coalesce(o.price_unit, 'fixed') else price_unit end,
    unit_price_cents = case when j.ask_price and o.price_cents is not null then case when o.price_unit = 'hour' then o.price_cents end else unit_price_cents end,
    start_at = case when j.trade then o.can_come_at else start_at end,
    asap = case when j.trade then false else asap end,
    included = case when j.trade and coalesce(o.included, '') <> '' then coalesce(included, '{}') || o.included else included end,
    eta_at = case when j.trade then o.can_come_at when j.asap then now() + make_interval(mins => o.eta_minutes) else j.start_at end
  where id = p_job;
  insert into job_secrets(job_id, start_code) values (p_job, lpad((floor(random()*10000))::int::text, 4, '0'))
  on conflict (job_id) do update set start_code = excluded.start_code;
  update job_offers set status = case when worker_id = p_worker then 'chosen' else 'lost' end where job_id = p_job and status = 'pending';
  update job_offers set status = 'withdrawn' where worker_id = p_worker and job_id <> p_job and status = 'pending'
    and not exists (select 1 from jobs x where x.id = job_offers.job_id and x.trade);
end $function$;

-- The customer's list: each person's own price and whether it is fixed or by the hour.
drop function if exists public.offers_for_job(uuid);
create function public.offers_for_job(p_job uuid)
 RETURNS TABLE(worker_id uuid, full_name text, photo_path text, id_verified boolean, rating numeric, jobs_done bigint, jobs_for_me bigint, eta_minutes integer, distance_km numeric, expires_at timestamp with time zone, is_new boolean, category text, cat_rating numeric, cat_jobs bigint, local_customers bigint, suburb text, turns_up integer, scores jsonb, price_cents integer, included text, can_come_at timestamp with time zone, business_name text, age integer, gender text, price_unit text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, split_part(p.full_name,' ',1) || coalesce(' ' || left(nullif(split_part(p.full_name,' ',2),''),1) || '.', ''),
         p.photo_path, p.id_status = 'verified', public.rating_of(p.id),
         (select count(*) from jobs x where x.worker_id = p.id and x.status = 'confirmed'),
         (select count(*) from jobs x where x.worker_id = p.id and x.customer_id = j.customer_id and x.status in ('finished','confirmed')),
         o.eta_minutes, round(km_between(w.base_suburb_id, j.suburb_id)::numeric, 0), o.expires_at,
         (select count(*) from jobs x where x.worker_id = p.id and x.status = 'confirmed') < 3,
         c.name, ri.rating, ri.jobs,
         (select count(distinct x.customer_id) from jobs x where x.worker_id = p.id and x.suburb_id = j.suburb_id and x.status = 'confirmed' and x.customer_id <> j.customer_id),
         s.name, public.turns_up(p.id), public.scores_of(p.id, jt.category_id),
         o.price_cents, o.included, o.can_come_at, nullif(trim(w.business_name), ''), public.age_years(p.birth_date),
         case when p.gender in ('man','woman') then p.gender end, o.price_unit
  from job_offers o join jobs j on j.id = o.job_id join profiles p on p.id = o.worker_id join workers w on w.id = o.worker_id
  join job_types jt on jt.id = j.job_type_id left join categories c on c.id = jt.category_id join suburbs s on s.id = j.suburb_id
  cross join lateral public.rating_in(p.id, jt.category_id) ri
  where o.job_id = p_job and j.customer_id = auth.uid() and j.status = 'searching'
    and o.status = 'pending' and o.expires_at > now() and not p.suspended
  order by case when j.trade then public.is_premium(o.worker_id) end desc nulls last,
           case when j.trade then o.price_cents end asc nulls last,
           coalesce(public.rating_of(p.id), 4.5) - 0.3 * public.drops_90d(p.id) desc,
           (select avg(extract(epoch from (o2.created_at - j2.searching_at))) from job_offers o2 join jobs j2 on j2.id = o2.job_id
             where o2.worker_id = p.id and o2.created_at > now() - interval '60 days') asc nulls last,
           o.created_at
$function$;

-- The worker's pending job shows their own price and whether it is by the hour.
drop function if exists public.my_offers();
create function public.my_offers()
 RETURNS TABLE(job_id uuid, title text, category text, icon text, suburb text, pay_cents integer, eta_minutes integer, expires_at timestamp with time zone, status text, customer_name text, trade boolean, can_come_at timestamp with time zone, included text, cover_path text, pay_unit text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select j.id, coalesce(j.title, jt.name), c.name, coalesce(c.icon,'other'), s.name, coalesce(o.price_cents, j.price_cents), o.eta_minutes, o.expires_at,
         case when j.status = 'cancelled' and o.status in ('pending','lost') then 'cancelled'
              when o.status = 'pending' and j.status <> 'searching' then 'lost'
              when o.status = 'pending' and o.expires_at <= now() then case when j.trade then 'expired' else 'lost' end
              when o.status = 'lost' and j.trade and j.worker_id is null then 'expired'
              else o.status end,
         coalesce((select nullif(trim(b.name), '') from public.business_account_of(j.customer_id) b where b.id is not null), split_part(p.full_name,' ',1)),
         j.trade, o.can_come_at, o.included,
         (select m.path from job_media m where m.job_id = j.id and m.kind = 'photo' order by m.sort limit 1),
         o.price_unit
  from job_offers o join jobs j on j.id = o.job_id join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id join suburbs s on s.id = j.suburb_id join profiles p on p.id = j.customer_id
  where o.worker_id = auth.uid() and o.created_at > now() - case when j.trade then interval '3 days' else interval '1 day' end and o.status in ('pending','ignored','lost')
  order by o.created_at desc
$function$;

-- Workers' job lists and the job screen say when the customer is asking for prices.
create or replace function public.available_jobs_v2()
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select to_jsonb(a) || jsonb_build_object('priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access,
    'quotes_in', public.replies_in(j.id), 'quote_cap', j.quote_cap, 'closes_at', j.closes_at,
    'can_reply', j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap),
    'cant_reason', case when j.quote_cap is null then null when j.closes_at is not null and j.closes_at <= now() then 'Replies have closed'
                        when public.replies_in(j.id) >= j.quote_cap then 'Full' end,
    'customer_card', (select card_last4 is not null from profiles where id = j.customer_id),
    'customer_paid_jobs', (select count(*) from jobs x where x.customer_id = j.customer_id and x.status = 'confirmed'),
    'customer_cancel_pct', (select case when count(*) >= 3 then round(100.0 * count(*) filter (where x.status = 'cancelled' and x.cancelled_by is distinct from 'system') / count(*)) end
                            from jobs x where x.customer_id = j.customer_id and x.status <> 'awaiting_payment'),
    'band', to_jsonb(public.job_band(j)),
    'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
    'lead_cents', case when j.trade and coalesce((select value from settings where key = 'leads_on'), 'off') = 'on'
                       and not exists (select 1 from lead_charges c where c.job_id = j.id and c.worker_id = auth.uid()) then case when public.is_premium(auth.uid()) then 0 else public.job_lead_cents(j) end end,
    'premium_only', j.trade and not public.is_premium(auth.uid()) and coalesce(public.job_value_cents(j), 0) > public.setting_int('premium_only_over_cents', 200000),
    'plus_needed', public.plus_needed(auth.uid(), j),
    'business_name', (select nullif(trim(b.name), '') from public.business_account_of(j.customer_id) b where b.id is not null),
    'ask_price', j.ask_price)
  from public.available_jobs() a join jobs j on j.id = a.id
$function$;

create or replace function public.job_preview(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', j.id, 'job_name', coalesce(j.title, jt.name), 'category', c.name, 'icon', coalesce(c.icon, 'other'), 'suburb', s.name,
    'distance_km', round(km_between(w.base_suburb_id, j.suburb_id)::numeric, 1), 'earn_cents', j.price_cents, 'max_hours', jt.max_hours,
    'asap', j.asap, 'start_at', j.start_at, 'details', j.details,
    'included', case when cardinality(j.included) > 0 then j.included else jt.included end,
    'excluded', case when cardinality(j.included) > 0 then j.excluded else jt.excluded end,
    'cover_path', (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1),
    'photo_count', (select count(*)::int from job_media m where m.job_id = j.id and m.kind = 'photo'),
    'video_path', (select path from job_media m where m.job_id = j.id and m.kind = 'video' limit 1),
    'customer_id', p.id,
    'customer_name', split_part(p.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(p.full_name, ' ', 2), ''), 1) || '.', ''),
    'customer_photo', p.photo_path, 'customer_verified', p.id_status = 'verified', 'customer_rating', public.rating_of(p.id),
    'customer_jobs', (select count(*) from jobs x where x.customer_id = p.id and x.status not in ('cancelled', 'awaiting_payment')),
    'customer_since', p.created_at, 'searching_at', j.searching_at,
    'others_keen', (select count(*) from job_offers o where o.job_id = j.id and o.status = 'pending' and o.expires_at > now()),
    'invited_me', coalesce(auth.uid() = any(j.invited), false), 'customer_scores', public.scores_of(p.id),
    'trade', j.trade, 'budget_min_cents', j.budget_min_cents, 'budget_max_cents', j.budget_max_cents,
    'urgent', false, 'pay_method', j.pay_method, 'price_unit', j.price_unit, 'unit_price_cents', j.unit_price_cents, 'unit_qty', j.unit_qty,
    'priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access,
    'quotes_in', public.replies_in(j.id), 'quote_cap', j.quote_cap, 'closes_at', j.closes_at,
    'can_reply', j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap),
    'cant_reason', case when j.quote_cap is null then null when j.closes_at is not null and j.closes_at <= now() then 'Replies have closed'
                        when public.replies_in(j.id) >= j.quote_cap then 'Full' end,
    'band', to_jsonb(public.job_band(j)),
    'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
    'ask_price', j.ask_price)
  from jobs j
  join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id
  join suburbs s on s.id = j.suburb_id
  join profiles p on p.id = j.customer_id
  left join workers w on w.id = auth.uid()
  where j.id = p_job and j.status = 'searching' and auth.uid() is not null
    and j.customer_id <> auth.uid() and not public.blocked_between(auth.uid(), j.customer_id)
$function$;

-- New-job alerts say "name your price" in place of a price.
create or replace function public.notify_new_job(j jobs)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w workers; v_cat text; v_sub text; v_plus boolean := public.is_plus(j.customer_id);
        v_pay text := case when j.ask_price then 'name your price' else public.price_words(j.price_unit, j.price_cents, j.unit_price_cents) end;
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
             when w.id = any(j.invited) then format('%s sent you a job, %s', public.first_name(j.customer_id), v_pay)
             else format('New job near you, %s', v_pay) end,
        format('%s. %s, %s.', coalesce(j.title, v_cat), v_sub,
          case when j.asap then case when j.trade then 'wanted today' else 'as soon as possible' end else to_char(j.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end),
        case when j.trade then '/work?trade=feed' else '/work' end, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
    end if;
  end loop;
end $function$;

-- The customer is told each price as it comes in.
create or replace function public.offers_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs; v_rating numeric; v_jobs bigint; v_ver boolean; w text := public.first_name(new.worker_id);
begin
  select * into j from jobs where id = new.job_id;
  if tg_op = 'INSERT' and new.status = 'pending' then
    if j.trade then
      perform public.notify(j.customer_id, format('%s sent a quote, $%s', w, new.price_cents / 100),
        format('Can come %s.', to_char(new.can_come_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am')) || coalesce(' ' || new.included, ''),
        '/job/' || j.id, null, jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'New quote'));
      return null;
    end if;
    select public.rating_of(new.worker_id), (select count(*) from jobs x where x.worker_id = new.worker_id and x.status in ('finished','confirmed')),
           (select id_status = 'verified' from profiles where id = new.worker_id)
      into v_rating, v_jobs, v_ver;
    perform public.notify(j.customer_id,
      case when j.ask_price and new.price_cents is not null then format('%s sent their price, %s', w, public.price_words(new.price_unit, new.price_cents, new.price_cents))
           when j.asap then format('%s can be there at %s', w, to_char((now() + make_interval(mins => new.eta_minutes)) at time zone 'Australia/Brisbane', 'FMHH12:MI am'))
           else format('%s is free for your job', w) end,
      public.cap_first(concat_ws(', ', case when v_rating is not null then v_rating || ' rating' end,
                case when v_jobs = 0 then 'new to Mahi Man' else v_jobs || ' job' || case when v_jobs = 1 then '' else 's' end end,
                case when v_ver then 'ID verified' end)) || '.',
      '/job/' || j.id, 'OFFER', jsonb_build_object('job', j.id, 'worker', new.worker_id, 'name', w, 'email', 'Someone can help'));
  elsif tg_op = 'UPDATE' and new.status = 'lost' and old.status = 'pending' and j.status <> 'cancelled' and new.credit_back_at is null then
    perform public.notify(new.worker_id, 'Not this time', format('%s chose someone else. The next one''s yours.', public.first_name(j.customer_id)), '/work', null, jsonb_build_object('job', j.id));
  end if;
  return null;
end $function$;

grant execute on function public.create_job(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, boolean) to authenticated;
grant execute on function public.offer_job(uuid, integer, integer, text, timestamptz, text) to authenticated;
grant execute on function public.offers_for_job(uuid) to authenticated;
grant execute on function public.my_offers() to authenticated;
-- Same access as before: signed-in people only.
revoke all on function public.create_job(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, boolean) from public, anon;
revoke all on function public.offer_job(uuid, integer, integer, text, timestamptz, text) from public, anon;
revoke all on function public.offers_for_job(uuid) from public, anon;
revoke all on function public.my_offers() from public, anon;

-- The app posts through create_job_v3: it passes Ask for prices on.
drop function if exists public.create_job_v3(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, text, text, text, text, boolean, integer[]);
create function public.create_job_v3(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamp with time zone, p_details text, p_media jsonb, p_price_cents integer, p_invited uuid[], p_open_after_minutes integer, p_included text[], p_excluded text[], p_skills integer[], p_budget_min_cents integer, p_budget_max_cents integer, p_pay_method text, p_urgent boolean DEFAULT false, p_title text DEFAULT NULL::text, p_extra_categories integer[] DEFAULT '{}'::integer[], p_price_unit text DEFAULT 'fixed'::text, p_unit_price_cents integer DEFAULT NULL::integer, p_unit_qty numeric DEFAULT NULL::numeric, p_priority text DEFAULT 'good'::text, p_kind text DEFAULT NULL::text, p_size text DEFAULT NULL::text, p_access text DEFAULT NULL::text, p_women_only boolean DEFAULT false, p_skill_types integer[] DEFAULT '{}'::integer[], p_ask_price boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false); j jobs; v_types int[];
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select what matters most'; end if;
  if p_priority = 'best' and not (public.is_plus(auth.uid()) or public.is_business(auth.uid())) then raise exception 'Best quality is for Plus and Business members'; end if;
  if v_women and not exists (select 1 from profiles where id = auth.uid() and gender = 'woman') then v_women := false; end if;
  v_types := coalesce(array(select t.id from skill_types t where t.active and t.id = any(coalesce(p_skill_types, '{}')) and t.skill_id = any(coalesce(p_skills, '{}'))), '{}');
  perform set_config('mm.job_extra', jsonb_build_object('priority', coalesce(p_priority, 'good'), 'kind', p_kind, 'size', p_size, 'access', p_access,
    'women_only', v_women, 'types', to_jsonb(v_types))::text, true);
  v_id := public.create_job(p_job_type, p_suburb, p_address, p_notes, p_asap, p_start_at, p_details, p_media, p_price_cents, p_invited, p_open_after_minutes,
    p_included, p_excluded, p_skills, p_budget_min_cents, p_budget_max_cents, p_pay_method, coalesce(p_urgent, false), p_title, p_extra_categories, p_price_unit, p_unit_price_cents, p_unit_qty,
    coalesce(p_ask_price, false));
  perform set_config('mm.job_extra', '', true);
  update jobs set quote_cap = greatest(5, least(8, coalesce((select c.quote_cap from job_types t join categories c on c.id = t.category_id where t.id = p_job_type), 5)))
   where id = v_id returning * into j;
  update jobs set closes_at = public.reply_window_end(j, coalesce(j.searching_at, now())) where id = v_id returning * into j;
  update jobs set decide_by = j.closes_at + interval '48 hours' where id = v_id;
  return v_id;
end $function$;
revoke all on function public.create_job_v3(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, text, text, text, text, boolean, integer[], boolean) from public, anon;
grant execute on function public.create_job_v3(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, text, text, text, text, boolean, integer[], boolean) to authenticated;
