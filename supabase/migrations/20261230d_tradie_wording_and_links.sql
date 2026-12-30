-- Tradie wording and links: no fee or commission talk, Business-app paths for tradie alerts,
-- the old win charge can never invoice anyone, and the budget watch is email only.

-- 1. trade_renewals: lead wording, /billing links, win reminder removed.
CREATE OR REPLACE FUNCTION public.trade_renewals()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p trade_plans;
begin
  for p in select * from trade_plans where plan = 'premium' and starts_on is not null and starts_on <= public.bne_today() and start_told_at is null loop
    update trade_plans set start_told_at = now() where worker_id = p.worker_id;
    perform public.notify(p.worker_id, 'Premium is on', format('Every lead is free until %s.', to_char(p.renews_at, 'FMDy FMDD Mon')), '/leads', null, '{}'::jsonb);
  end loop;
  for p in select * from trade_plans where plan = 'premium' and status = 'active' and offer_id is not null and offer_reminded_at is null and renews_at <= public.bne_today() + 7 loop
    update trade_plans set offer_reminded_at = now() where worker_id = p.worker_id;
    perform public.notify(p.worker_id, 'Your offer ends soon', format('It ends %s, then Premium is %s a year. Stop any time in How you pay.', to_char(p.renews_at, 'FMDy FMDD Mon'), public.money_txt(public.setting_int('premium_year_cents', 99900))), '/billing', null, jsonb_build_object('email', 'Your offer ends soon'));
  end loop;
  -- Renewals for monthly and yearly Premium (lifetime Premium never renews).
  for p in select * from trade_plans where plan = 'premium' and status = 'active' and renews_at <= current_date
             and not exists (select 1 from trade_orders o where o.worker_id = trade_plans.worker_id and o.status in ('requested', 'claimed') and o.kind = 'plan' and o.renewal) loop
    update trade_plans set offer_id = null where worker_id = p.worker_id;
    insert into trade_orders(worker_id, kind, plan, billing, jobs, amount_cents, renewal, launch)
    values (p.worker_id, 'plan', 'premium', coalesce(p.billing, 'month'), 0,
      public.setting_int('premium_year_cents', 99900), true, p.launch);
    perform public.notify(p.worker_id, 'Premium renews today', 'Your invoice is in How you pay. Pay within 7 days to stay on Premium.', '/billing', null, jsonb_build_object('email', 'Premium renewal'));
  end loop;
  -- Stopped, or a renewal unpaid for 7 days: back to pay per lead, and the launch price is gone.
  for p in select * from trade_plans where plan = 'premium' and ((status = 'stopped' and renews_at <= current_date)
             or (status = 'active' and renews_at <= current_date - 7)) loop
    update trade_plans set plan = 'standard', status = 'active', billing = null, renews_at = null, launch = false, launch_cents = null, updated_at = now() where worker_id = p.worker_id;
    update trade_orders set status = 'cancelled', note = 'Premium ended' where worker_id = p.worker_id and status = 'requested' and kind = 'plan';
    perform public.notify(p.worker_id, 'Premium has ended', 'You''re back on pay per lead.', '/billing', null, '{}'::jsonb);
  end loop;
end $function$;

-- 2. admin_trade_order_paid: Premium wording, leads bill, /billing links.
CREATE OR REPLACE FUNCTION public.admin_trade_order_paid(p_id bigint, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o trade_orders; f trade_offers; v_start date; v_until date;
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  select * into o from trade_orders where id = p_id for update;
  if not found or o.status not in ('requested', 'claimed') then raise exception 'That order isn''t waiting'; end if;
  update trade_orders set status = 'paid', paid_at = now(), note = coalesce(p_note, note) where id = p_id;
  if o.kind = 'plan' then
    insert into trade_plans(worker_id, plan, status, billing, jobs_left, renews_at, started_at)
    values (o.worker_id, 'premium', 'active', o.billing, 0, (current_date + case when o.billing = 'year' then interval '1 year' else interval '1 month' end)::date, now())
    on conflict (worker_id) do update set plan = 'premium', status = 'active', billing = o.billing, starts_on = null, offer_id = null,
      renews_at = (greatest(case when trade_plans.plan = 'premium' then coalesce(trade_plans.renews_at, current_date) else current_date end, current_date)
                   + case when o.billing = 'year' then interval '1 year' else interval '1 month' end)::date, updated_at = now();
    perform public.money_receipt('tradie', o.id);
    perform public.notify(o.worker_id, 'Payment received',
      'Confirmed. Premium is on: every lead is free, and you can quote jobs of $2,000 and up.', '/billing', null, '{}'::jsonb);
  elsif o.kind = 'offer' then
    select * into f from trade_offers where id = o.offer_id;
    v_start := case when f.starts_on > public.bne_today() then f.starts_on end;
    v_until := (coalesce(v_start, public.bne_today()) + make_interval(months => f.months))::date;
    insert into trade_plans(worker_id, plan, status, billing, jobs_left, renews_at, started_at, starts_on, offer_id)
    values (o.worker_id, 'premium', 'active', 'month', 0, v_until, now(), v_start, f.id)
    on conflict (worker_id) do update set plan = 'premium', status = 'active', billing = 'month', renews_at = v_until, starts_on = v_start,
      offer_id = f.id, offer_reminded_at = null, start_told_at = null, updated_at = now();
    perform public.money_receipt('tradie', o.id);
    perform public.notify(o.worker_id, 'Payment received',
      case when v_start is not null then format('Confirmed. Premium starts %s and runs until %s. Your receipt is in your email.', to_char(v_start, 'FMDy FMDD Mon'), to_char(v_until, 'FMDy FMDD Mon'))
           else format('Confirmed. Premium is on until %s. Your receipt is in your email.', to_char(v_until, 'FMDy FMDD Mon')) end, '/billing', null, '{}'::jsonb);
  elsif o.kind in ('win', 'lead') then
    perform public.money_receipt('tradie', o.id);
    perform public.notify(o.worker_id, 'Payment received', format('Confirmed. Your %s leads bill, reference TR-%s, is paid. Your receipt is in your email.', public.money_txt(o.amount_cents), o.id), '/billing', null, '{}'::jsonb);
  end if;
end $function$;

-- 3. admin_trade_launch_refund: pay per lead wording, /billing link.
CREATE OR REPLACE FUNCTION public.admin_trade_launch_refund(p_worker uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  if not exists (select 1 from trade_plans where worker_id = p_worker and launch and plan = 'premium') then raise exception 'They aren''t on lifetime Premium'; end if;
  update trade_plans set plan = 'standard', status = 'active', billing = null, renews_at = null, launch = false, launch_cents = null, updated_at = now() where worker_id = p_worker;
  update trade_orders set note = coalesce(p_note, 'Refunded under the money-back guarantee') where worker_id = p_worker and launch and status = 'paid';
  perform public.notify(p_worker, 'Refund on its way', format('Your %s lifetime Premium is refunded under the money-back guarantee. You''re on pay per lead now.',
    public.money_txt(public.setting_int('trade_launch_cents', 99900))), '/billing', null, '{}'::jsonb);
end $function$;

-- 4. money_receipt: no fee wording on receipts.
CREATE OR REPLACE FUNCTION public.money_receipt(p_kind text, p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare who uuid; ref text; amt int; what text; em text; paid timestamptz; tbl text; dd text;
begin
  if p_kind = 'topup' then select customer_id, reference, amount_cents, format('Mahi Man credit (%s)', public.money_txt(coalesce(credit_cents, amount_cents))), paid_at into who, ref, amt, what, paid from topups where id = p_id;
  elsif p_kind = 'plus' then select customer_id, reference, amount_cents, format('Mahi Man Plus, %s months', months), paid_at into who, ref, amt, what, paid from plus_orders where id = p_id;
  elsif p_kind = 'business' then select customer_id, reference, amount_cents, 'Mahi Man for Business, 12 months', paid_at into who, ref, amt, what, paid from business_orders where id = p_id;
  elsif p_kind = 'gift' then select buyer_id, reference, amount_cents, format('Gift card for %s', to_name), paid_at into who, ref, amt, what, paid from gift_cards where id = p_id;
  elsif p_kind = 'tradie' then select t.worker_id, 'TR-' || t.id, t.amount_cents,
      coalesce((select format('%s, %s months of Premium', f.name, f.months) from trade_offers f where f.id = t.offer_id),
        case when t.kind = 'lead' then coalesce(t.note, 'Mahi Man leads') when t.kind = 'win' then 'Leads' || coalesce(': ' || (select j.title from jobs j where j.id = t.job_id), '')
             when t.billing = 'year' then 'Premium, yearly' else 'Premium, monthly' end), t.paid_at
      into who, ref, amt, what, paid from trade_orders t where t.id = p_id and t.kind in ('plan', 'offer', 'win', 'lead');
  else return; end if;
  if who is null then return; end if;
  em := public.email_of(who);
  if em is null then return; end if;
  dd := to_char(coalesce(paid, now()) at time zone 'Australia/Brisbane', 'FMDy FMDD Mon');
  insert into email_queue(to_email, kind, data) values (em, 'receipt', jsonb_build_object(
    'first', public.first_name(who), 'name', (select full_name from profiles where id = who), 'number', ref, 'for', what,
    'total_cents', amt, 'method', 'Bank transfer', 'issued', dd, 'paid_on', dd,
    'lines', jsonb_build_array(jsonb_build_object('date', dd, 'job', what, 'who', '', 'cents', amt))));
  tbl := case p_kind when 'topup' then 'topups' when 'plus' then 'plus_orders' when 'business' then 'business_orders' when 'tradie' then 'trade_orders' else 'gift_cards' end;
  execute format('update %I set receipt_sent_at = now(), receipt_sent_to = $1 where id = $2', tbl) using em, p_id;
end $function$;

-- 5. trade_win_fee: no-op. Mahi Man never charges on a won job. (AFTER trigger, so return null.)
CREATE OR REPLACE FUNCTION public.trade_win_fee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return null;
end $function$;

-- 6. get_lead: bill wording.
CREATE OR REPLACE FUNCTION public.get_lead(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w workers; j jobs; v_biz text; v_amt int;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  if coalesce((select value from settings where key = 'leads_on'), 'off') <> 'on' then raise exception 'Send a quote on this job instead'; end if;
  if exists (select 1 from lead_charges where job_id = p_job and worker_id = w.id) then return public.lead_contact(p_job); end if;
  if public.provider_owing(w.id) >= public.setting_int('provider_block_owing_cents', 5000) then
    raise exception 'PAY_FEES: You have % to pay on your Mahi Man bill. Pay it to keep getting leads.', public.money_txt(public.provider_owing(w.id));
  end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'searching' or not j.trade then raise exception 'This job has been taken'; end if;
  if not exists (select 1 from public.available_jobs_v2() x where (x->>'id')::uuid = p_job) then raise exception 'This job is not available to you'; end if;
  if j.closes_at is not null and j.closes_at < now() then raise exception 'This job has closed'; end if;
  if j.quote_cap is not null and public.replies_in(j.id, w.id) >= j.quote_cap then raise exception 'This job has all the tradies it can take'; end if;
  v_amt := public.lead_take(w.id, j);
  insert into lead_charges(worker_id, job_id, amount_cents, job_value_cents, prepaid) values (w.id, j.id, v_amt, public.job_value_cents(j), true);
  insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at)
  values (j.id, w.id, 60, 'pending', now(), coalesce(j.decide_by, now() + interval '48 hours'))
  on conflict (job_id, worker_id) do nothing;
  v_biz := coalesce(nullif(trim(w.business_name), ''), public.first_name(w.id));
  perform public.notify(j.customer_id, format('%s has your job', v_biz), format('They''ll be in touch about %s.', coalesce(j.title, 'your job')),
    '/job/' || j.id, null, jsonb_build_object('job', j.id));
  return public.lead_contact(p_job);
end $function$;

-- 7. admin_top_decide: clean body, Business-app link.
CREATE OR REPLACE FUNCTION public.admin_top_decide(p_worker uuid, p_approve boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.staff_can('checks') then raise exception 'Admins only'; end if;
  update workers set top_status = case when p_approve then 'approved' else 'declined' end, top_reason = case when p_approve then null else nullif(trim(p_reason),'') end,
    top_decided_at = now() where id = p_worker and top_status = 'applied';
  if not found then raise exception 'Already decided'; end if;
  perform public.notify(p_worker,
    case when p_approve then 'You''re a Top tradie' else 'Top tradie: not this time' end,
    case when p_approve then 'You can now quote on Best quality jobs.' else coalesce(nullif(trim(p_reason),''), 'Something didn''t check out.') || ' Fix it and apply again.' end,
    '/profile?p=level', null, jsonb_build_object('kind', 'top'));
end $function$;

-- 8a. notify_new_job: trade jobs open Leads in the Business app; worker jobs keep /work.
CREATE OR REPLACE FUNCTION public.notify_new_job(j jobs)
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
        case when j.trade then '/leads' else '/work' end, null, jsonb_build_object('job', j.id, 'kind', 'jobs'));
    end if;
  end loop;
end $function$;

-- 8b. lead_bills: alert opens Billing in the Business app.
CREATE OR REPLACE FUNCTION public.lead_bills()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_id bigint; v_month text; em text; v_due date := public.bne_today() + 14;
  v_cut timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane';
begin
  for r in select worker_id, count(*) n, sum(amount_cents)::int total, min(created_at) first_at
           from lead_charges where order_id is null and not prepaid and created_at < v_cut group by worker_id loop
    v_month := to_char(r.first_at at time zone 'Australia/Brisbane', 'FMMonth YYYY');
    insert into trade_orders(worker_id, kind, plan, jobs, amount_cents, note) values (r.worker_id, 'lead', 'standard', r.n, r.total, format('Leads for %s', v_month)) returning id into v_id;
    update lead_charges set order_id = v_id where worker_id = r.worker_id and order_id is null and not prepaid and created_at < v_cut;
    perform public.notify(r.worker_id, format('Your leads bill for %s', v_month),
      format('%s %s, %s. Reference TR-%s, due in 14 days.', r.n, case when r.n = 1 then 'lead' else 'leads' end, public.money_txt(r.total), v_id), '/billing', null, '{}'::jsonb);
    em := public.email_of(r.worker_id);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'invoice', jsonb_build_object(
        'first', public.first_name(r.worker_id), 'name', (select full_name from profiles where id = r.worker_id), 'number', 'TR-' || v_id,
        'total_cents', r.total, 'issued', to_char(public.bne_today(), 'FMDy FMDD Mon'), 'due', to_char(v_due, 'FMDy FMDD Mon'),
        'link', '/work?pay=fees', 'who_head', 'Where',
        'doc_title', format('Mahi Man leads for %s.', v_month),
        'intro', format('Your leads for %s: %s %s.', v_month, r.n, case when r.n = 1 then 'lead' else 'leads' end),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('date', to_char(c.created_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon'),
                   'job', coalesce(j.title, 'Job'), 'who', coalesce(s.name, ''), 'cents', c.amount_cents) order by c.created_at)
                 from lead_charges c left join jobs j on j.id = c.job_id left join suburbs s on s.id = j.suburb_id where c.order_id = v_id), '[]'::jsonb)));
    end if;
  end loop;
end $function$;

-- 8c. trade_credit_back: alert opens Billing in the Business app.
CREATE OR REPLACE FUNCTION public.trade_credit_back(p_job uuid, p_worker uuid, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update job_offers set credit_back_at = now() where job_id = p_job and worker_id = p_worker and credit_used and credit_back_at is null;
  if not found then return false; end if;
  update trade_plans set jobs_left = jobs_left + 1, updated_at = now() where worker_id = p_worker;
  insert into trade_credit_log(worker_id, job_id, change, reason) values (p_worker, p_job, 1, p_reason);
  perform public.notify(p_worker, 'Job back on your plan', p_reason || '. You have it back to use on another job.', '/billing', null, jsonb_build_object('job', p_job));
  return true;
end $function$;

-- 9. business_budget_watch: email only, no push or app alert.
CREATE OR REPLACE FUNCTION public.business_budget_watch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b business_accounts; m0 timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'; spent int; em text;
begin
  b := public.business_account_of(new.customer_id);
  if b.id is null or b.month_budget_cents is null or b.budget_alerted_month = (m0 at time zone 'Australia/Brisbane')::date then return null; end if;
  select coalesce(sum(price_cents), 0) into spent from jobs
   where created_at >= m0 and status <> 'cancelled'
     and (customer_id = b.owner_id or customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null));
  if spent > b.month_budget_cents then
    update business_accounts set budget_alerted_month = (m0 at time zone 'Australia/Brisbane')::date where id = b.id;
    em := public.email_of(b.owner_id);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'alert', jsonb_build_object(
        'eyebrow', 'Monthly budget', 'title', 'Over your monthly budget',
        'body', format('Your team has booked %s this month, over your %s budget.', public.money_txt(spent), public.money_txt(b.month_budget_cents)),
        'url', '/console'));
    end if;
  end if;
  return null;
end $function$;
