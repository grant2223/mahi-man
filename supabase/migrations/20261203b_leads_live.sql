-- Pay per lead, as live on 3 Dec 2026. Supersedes the drafts of these functions in 20261203a.
-- Bills, receipts, paid claims and the tradie's owing list all know kind 'lead'.

CREATE OR REPLACE FUNCTION public.admin_money(p_view text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rows jsonb; tz text := 'Australia/Brisbane'; m timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane';
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  with all_rows as (
    select 'invoice' kind, i.id, i.number ref, p.full_name who, 'Customer · ' || case p.invoice_plan when 'now' then 'after each job' when 'weekly' then 'weekly' else 'every 2 weeks' end what,
      (select count(*) from customer_fees f where f.invoice_id = i.id)::text || ' job' || case when (select count(*) from customer_fees f where f.invoice_id = i.id) = 1 then '' else 's' end item,
      i.total_cents amount, i.due_at due, case when i.status = 'due' and i.due_at < now() then 'late' when i.status = 'due' then 'due' else i.status end state,
      (i.due_at < now() - make_interval(days => setting_int('invoice_pause_days')) and i.status = 'due') paused, i.issued_at created, i.paid_at paid_at
    from customer_invoices i join profiles p on p.id = i.customer_id where i.status <> 'void'
    union all
    select 'topup', t.id, t.reference, p.full_name, 'Customer · top-up by bank', '', t.amount_cents, t.created_at + interval '3 days',
      case when t.status = 'claimed' then 'claimed' when t.status = 'paid' then 'paid' else 'due' end, false, t.created_at, t.paid_at
    from topups t join profiles p on p.id = t.customer_id where t.via = 'bank' and t.status <> 'cancelled'
    union all
    select 'gift', g.id, g.reference, coalesce(p.full_name, g.from_name), 'Gift card by bank', 'For ' || g.to_name, g.amount_cents, g.created_at + interval '3 days',
      case when g.status = 'claimed' then 'claimed' when g.status = 'paid' then 'paid' else 'due' end, false, g.created_at, g.paid_at
    from gift_cards g left join profiles p on p.id = g.buyer_id where g.via = 'bank' and g.status <> 'cancelled'
    union all
    select 'plus', o.id, o.reference, p.full_name, 'Customer · Plus by bank', o.months || ' months', o.amount_cents, o.created_at + interval '3 days',
      case when o.status = 'claimed' then 'claimed' when o.status = 'paid' then 'paid' else 'due' end, false, o.created_at, o.paid_at
    from plus_orders o join profiles p on p.id = o.customer_id where o.status <> 'cancelled'
    union all
    select 'tradie', o.id, 'TR-' || o.id, coalesce(w.business_name, p.full_name), 'Worker, ' || case when o.kind = 'plan' then case when o.launch then 'Premium for life, launch offer' when o.billing = 'year' then 'Premium, yearly' else 'Premium, monthly' end when o.kind = 'lead' then coalesce(o.note, 'Leads') when o.kind = 'win' then 'Fee for a job won' when o.kind = 'offer' then coalesce((select f.name from trade_offers f where f.id = o.offer_id), 'Offer') else o.jobs || ' jobs' end, '',
      o.amount_cents, o.created_at + interval '7 days', case when o.status = 'paid' then 'paid' when o.status = 'claimed' then 'claimed' else 'due' end, false, o.created_at, o.paid_at
    from trade_orders o join profiles p on p.id = o.worker_id left join workers w on w.id = o.worker_id where o.status in ('requested', 'claimed', 'paid')
    union all
    select 'partner', v.id, 'PA-' || v.id, pa.business_name, 'Partner · ' || initcap(pa.plan), to_char(v.period_start, 'Mon YYYY'),
      v.amount_cents, (v.period_start + 7)::timestamptz, case when v.status = 'paid' then 'paid' else 'due' end, false, v.created_at, v.paid_at
    from partner_invoices v join partners pa on pa.id = v.partner_id where v.status <> 'cancelled'
  )
  select coalesce(jsonb_agg(to_jsonb(r) || public.money_claim(r.kind, r.id) order by (r.state = 'claimed') desc, (r.state = 'late') desc, r.due), '[]'::jsonb) into rows from all_rows r
  where case p_view when 'open' then r.state in ('due', 'late', 'claimed') when 'late' then r.state = 'late' when 'paid' then r.state = 'paid'
                    when 'topups' then r.kind in ('topup', 'gift', 'plus') else true end;
  return jsonb_build_object('rows', rows,
    'due_week', (select coalesce(sum(total_cents), 0) from customer_invoices where status in ('due', 'claimed') and due_at < now() + interval '7 days' and due_at >= now()),
    'due_week_n', (select count(*) from customer_invoices where status in ('due', 'claimed') and due_at < now() + interval '7 days' and due_at >= now()),
    'late', (select coalesce(sum(total_cents), 0) from customer_invoices where status = 'due' and due_at < now()),
    'late_n', (select count(*) from customer_invoices where status = 'due' and due_at < now()),
    'paid_month', (select coalesce(sum(total_cents), 0) from customer_invoices where status = 'paid' and paid_at >= m)
                + (select coalesce(sum(amount_cents), 0) from topups where status = 'paid' and paid_at >= m)
                + (select coalesce(sum(amount_cents), 0) from gift_cards where status = 'paid' and paid_at >= m)
                + (select coalesce(sum(amount_cents), 0) from plus_orders where status = 'paid' and paid_at >= m),
    'paid_month_n', (select count(*) from customer_invoices where status = 'paid' and paid_at >= m)
                + (select count(*) from topups where status = 'paid' and paid_at >= m)
                + (select count(*) from gift_cards where status = 'paid' and paid_at >= m)
                + (select count(*) from plus_orders where status = 'paid' and paid_at >= m));
end $function$
;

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
      'Confirmed. Premium is on. You keep 100% of every job. Your receipt is in your email.', '/work', null, '{}'::jsonb);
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
           else format('Confirmed. Premium is on until %s. Your receipt is in your email.', to_char(v_until, 'FMDy FMDD Mon')) end, '/work', null, '{}'::jsonb);
  elsif o.kind in ('win', 'lead') then
    perform public.money_receipt('tradie', o.id);
    perform public.notify(o.worker_id, 'Payment received', format('Confirmed. Your %s Mahi Man fee, reference TR-%s, is paid. Your receipt is in your email.', public.money_txt(o.amount_cents), o.id), '/work', null, '{}'::jsonb);
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.get_lead(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w workers; j jobs; v_biz text;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  if coalesce((select value from settings where key = 'leads_on'), 'off') <> 'on' then raise exception 'Send a quote on this job instead'; end if;
  if exists (select 1 from lead_charges where job_id = p_job and worker_id = w.id) then return public.lead_contact(p_job); end if;
  if public.provider_owing(w.id) >= public.setting_int('provider_block_owing_cents', 5000) then
    raise exception 'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep getting leads.', public.money_txt(public.provider_owing(w.id));
  end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'searching' or not j.trade then raise exception 'This job has been taken'; end if;
  if not exists (select 1 from public.available_jobs_v2() x where (x->>'id')::uuid = p_job) then raise exception 'This job is not available to you'; end if;
  if j.closes_at is not null and j.closes_at < now() then raise exception 'This job has closed'; end if;
  if j.quote_cap is not null and public.replies_in(j.id, w.id) >= j.quote_cap then raise exception 'This job has all the tradies it can take'; end if;
  insert into lead_charges(worker_id, job_id, amount_cents, job_value_cents) values (w.id, j.id, public.job_lead_cents(j), (public.job_band(j))[2]);
  -- The customer sees them straight away, can message them, and picks them once their price is in.
  insert into job_offers(job_id, worker_id, eta_minutes, status, created_at, expires_at)
  values (j.id, w.id, 60, 'pending', now(), coalesce(j.decide_by, now() + interval '48 hours'))
  on conflict (job_id, worker_id) do nothing;
  v_biz := coalesce(nullif(trim(w.business_name), ''), public.first_name(w.id));
  perform public.notify(j.customer_id, format('%s has your job', v_biz), format('They''ll be in touch about %s.', coalesce(j.title, 'your job')),
    '/job/' || j.id, null, jsonb_build_object('job', j.id));
  return public.lead_contact(p_job);
end $function$
;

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
           from lead_charges where order_id is null and created_at < v_cut group by worker_id loop
    v_month := to_char(r.first_at at time zone 'Australia/Brisbane', 'FMMonth YYYY');
    insert into trade_orders(worker_id, kind, plan, jobs, amount_cents, note) values (r.worker_id, 'lead', 'standard', r.n, r.total, format('Leads for %s', v_month)) returning id into v_id;
    update lead_charges set order_id = v_id where worker_id = r.worker_id and order_id is null and created_at < v_cut;
    perform public.notify(r.worker_id, format('Your leads bill for %s', v_month),
      format('%s %s, %s. Reference TR-%s, due in 14 days.', r.n, case when r.n = 1 then 'lead' else 'leads' end, public.money_txt(r.total), v_id), '/work?pay=fees', null, '{}'::jsonb);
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
end $function$
;

CREATE OR REPLACE FUNCTION public.lead_contact(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('job', j.id, 'name', p.full_name, 'first', public.first_name(p.id), 'phone', p.phone, 'email', public.email_of(p.id),
    'address', j.address, 'suburb', s.name, 'postcode', s.postcode, 'got_at', c.created_at, 'cents', c.amount_cents)
  from lead_charges c join jobs j on j.id = c.job_id join profiles p on p.id = j.customer_id left join suburbs s on s.id = j.suburb_id
  where c.job_id = p_job and c.worker_id = auth.uid()
$function$
;

CREATE OR REPLACE FUNCTION public.lead_price_cents(p_value integer)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_value is null or p_value <= public.setting_int('lead_1_upto_cents', 500000) then public.setting_int('lead_1_cents', 2000)
    when p_value <= public.setting_int('lead_2_upto_cents', 1500000) then public.setting_int('lead_2_cents', 4000)
    when p_value <= public.setting_int('lead_3_upto_cents', 5000000) then public.setting_int('lead_3_cents', 7000)
    else public.setting_int('lead_4_cents', 10000) end
$function$
;

CREATE OR REPLACE FUNCTION public.money_receipt(p_kind text, p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare who uuid; ref text; amt int; what text; em text; paid timestamptz; tbl text; dd text;
begin
  if p_kind = 'topup' then select customer_id, reference, amount_cents, format('Booking fee credit (%s)', '$' || to_char(coalesce(credit_cents, amount_cents) / 100.0, 'FM999990.00')), paid_at into who, ref, amt, what, paid from topups where id = p_id;
  elsif p_kind = 'plus' then select customer_id, reference, amount_cents, format('Mahi Man Plus, %s months', months), paid_at into who, ref, amt, what, paid from plus_orders where id = p_id;
  elsif p_kind = 'gift' then select buyer_id, reference, amount_cents, format('Gift card for %s', to_name), paid_at into who, ref, amt, what, paid from gift_cards where id = p_id;
  elsif p_kind = 'tradie' then select t.worker_id, 'TR-' || t.id, t.amount_cents,
      coalesce((select format('%s, %s months of Premium', f.name, f.months) from trade_offers f where f.id = t.offer_id),
        case when t.kind = 'lead' then coalesce(t.note, 'Mahi Man leads') when t.kind = 'win' then 'Mahi Man fee, 20% of the job' || coalesce(': ' || (select j.title from jobs j where j.id = t.job_id), '')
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
  tbl := case p_kind when 'topup' then 'topups' when 'plus' then 'plus_orders' when 'tradie' then 'trade_orders' else 'gift_cards' end;
  execute format('update %I set receipt_sent_at = now(), receipt_sent_to = $1 where id = $2', tbl) using em, p_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.my_lead_jobs()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(x order by x->>'got_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', j.id, 'title', coalesce(j.title, 'Job'), 'details', j.details, 'customer', p.full_name, 'suburb', s.name, 'postcode', s.postcode,
      'got_at', c.created_at, 'cents', c.amount_cents, 'status', j.status, 'size', j.size, 'access', j.access, 'asap', j.asap, 'start_at', j.start_at,
      'band', to_jsonb(public.job_band(j)), 'priority', j.priority,
      'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(m.path order by m.sort) from job_media m where m.job_id = j.id and m.kind = 'photo'), '[]'::jsonb),
      'won', j.worker_id = c.worker_id) x
    from lead_charges c join jobs j on j.id = c.job_id join profiles p on p.id = j.customer_id left join suburbs s on s.id = j.suburb_id
    where c.worker_id = auth.uid()
  ) y
$function$
;

CREATE OR REPLACE FUNCTION public.my_leads()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'on', coalesce((select value from settings where key = 'leads_on'), 'off') = 'on',
    'prices', jsonb_build_array(
      jsonb_build_object('upto', public.setting_int('lead_1_upto_cents', 500000), 'cents', public.setting_int('lead_1_cents', 2000)),
      jsonb_build_object('upto', public.setting_int('lead_2_upto_cents', 1500000), 'cents', public.setting_int('lead_2_cents', 4000)),
      jsonb_build_object('upto', public.setting_int('lead_3_upto_cents', 5000000), 'cents', public.setting_int('lead_3_cents', 7000)),
      jsonb_build_object('upto', null, 'cents', public.setting_int('lead_4_cents', 10000))),
    'month_cents', coalesce((select sum(amount_cents) from lead_charges where worker_id = auth.uid() and order_id is null), 0),
    'month_count', (select count(*) from lead_charges where worker_id = auth.uid() and order_id is null),
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'note', o.note, 'cents', o.amount_cents, 'count', o.jobs, 'status', o.status, 'at', o.created_at) order by o.created_at desc)
              from trade_orders o where o.worker_id = auth.uid() and o.kind = 'lead'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'cents', c.amount_cents, 'job', coalesce(j.title, 'Job'), 'suburb', s.name, 'billed', c.order_id is not null) order by c.created_at desc)
              from (select * from lead_charges where worker_id = auth.uid() order by created_at desc limit 60) c left join jobs j on j.id = c.job_id left join suburbs s on s.id = j.suburb_id), '[]'::jsonb))
$function$
;

CREATE OR REPLACE FUNCTION public.replies_in(p_job uuid, p_except uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(distinct w)::int from (
    select o.worker_id w from job_offers o where o.job_id = p_job and (o.status = 'chosen' or (o.status = 'pending' and o.expires_at > now()))
    union select c.worker_id from lead_charges c where c.job_id = p_job
  ) x where p_except is null or w <> p_except
$function$
;

CREATE OR REPLACE FUNCTION public.trade_claim_paid(p_id bigint, p_proof text, p_paid_on date, p_paid_part text, p_paid_from text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o trade_orders;
begin
  perform public.claim_check(p_proof, p_paid_on, p_paid_part, p_paid_from);
  update trade_orders set status = 'claimed', claimed_at = now(), proof_path = p_proof, paid_on = p_paid_on, paid_part = p_paid_part, paid_from = nullif(trim(p_paid_from), '')
   where id = p_id and worker_id = auth.uid() and status = 'requested' and kind in ('plan', 'offer', 'win', 'lead') returning * into o;
  if not found then raise exception 'That invoice is already paid'; end if;
  perform public.alert_money_team('Worker payment to check', public.claim_line(o.worker_id, o.amount_cents, 'TR-' || o.id,
    coalesce((select t.name from trade_offers t where t.id = o.offer_id),
      case when o.kind = 'win' then 'Mahi Man fee' when o.kind = 'lead' then coalesce(o.note, 'Leads bill') when o.billing = 'year' then 'yearly Premium' else 'monthly Premium' end),
    o.paid_on, o.paid_part, o.paid_from, o.proof_path));
end $function$
;

CREATE OR REPLACE FUNCTION public.trade_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w workers; v_hidden int := 0; v_pics jsonb := '[]'; r jsonb;
begin
  select * into w from workers where id = auth.uid();
  if false then
    select count(*), coalesce(jsonb_agg(c) filter (where c is not null and n <= 3), '[]') into v_hidden, v_pics from (
      select (select m.path from job_media m where m.job_id = j.id and m.kind = 'photo' order by m.sort limit 1) c, row_number() over (order by j.searching_at desc) n
      from jobs j where j.trade and j.status = 'searching' and public.worker_eligible(w, j) and not public.blocked_between(w.id, j.customer_id)
        and coalesce(w.abn, '') <> ''
        and exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(j.skill_ids))
        and not public.trade_standard_open(j) and public.trade_quotes(j.id) < public.trade_cap(j)) x;
  end if;
  select jsonb_build_object(
    'prices', public.trade_prices() || jsonb_build_object('qbcc_over_cents', public.setting_int('qbcc_over_cents', 330000)),
    'licences', coalesce((select jsonb_agg(distinct ct.short) from worker_credentials c join credential_types ct on ct.id = c.credential_type_id
                          where c.worker_id = auth.uid() and ct.trade and c.status = 'verified' and (c.expiry is null or c.expiry >= current_date)), '[]'::jsonb),
    'pending_licences', coalesce((select jsonb_agg(distinct ct.short) from worker_credentials c join credential_types ct on ct.id = c.credential_type_id
                          where c.worker_id = auth.uid() and ct.trade and c.status = 'pending'), '[]'::jsonb),
    'trades', coalesce((select jsonb_agg(k.id order by k.name) from worker_skills ws join skills k on k.id = ws.skill_id
                        where ws.worker_id = auth.uid() and k.trade and k.active), '[]'::jsonb),
    'can_trade', exists (select 1 from worker_job_types t join job_types jt on jt.id = t.job_type_id
                         join skills k on k.category_id = jt.category_id and k.trade and k.active where t.worker_id = auth.uid()),
    'insured', coalesce(w.insurance_expiry >= current_date, false),
    'abn', coalesce(coalesce(w.abn, '') <> '', false),
    'business_name', w.business_name,
    'offer', public.trade_offer_for(auth.uid()), 'launch', public.trade_launch_for(auth.uid()),
    'plan', (select jsonb_build_object('plan', p.plan, 'status', p.status, 'billing', p.billing, 'renews_at', p.renews_at, 'premium', public.is_premium(p.worker_id),
                         'starts_on', case when p.starts_on > public.bne_today() then p.starts_on end, 'offer', (select f.name from trade_offers f where f.id = p.offer_id), 'launch', p.launch)
             from trade_plans p where p.worker_id = auth.uid() and p.plan in ('standard', 'premium')),
    'order', (select jsonb_build_object('id', o.id, 'kind', o.kind, 'status', o.status, 'billing', o.billing, 'amount_cents', o.amount_cents, 'renewal', o.renewal, 'launch', o.launch, 'created_at', o.created_at,
                                'offer', (select jsonb_build_object('name', f.name, 'months', f.months, 'starts_on', f.starts_on) from trade_offers f where f.id = o.offer_id))
              from trade_orders o where o.worker_id = auth.uid() and o.status in ('requested', 'claimed') and o.kind in ('plan', 'offer') order by o.created_at desc limit 1),
    'owed', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status, 'reference', 'TR-' || o.id, 'amount_cents', o.amount_cents, 'job', coalesce(j.title, o.note, 'Job'), 'created_at', o.created_at) order by o.created_at)
              from trade_orders o left join jobs j on j.id = o.job_id where o.worker_id = auth.uid() and o.status in ('requested', 'claimed') and o.kind in ('win', 'lead')), '[]'),
    'won_this_month', (select count(*) from trade_orders o where o.worker_id = auth.uid() and o.kind = 'win' and o.created_at >= date_trunc('month', now())),
    'premium_now', jsonb_build_object('n', 0, 'photos', '[]'::jsonb),
    'owing_cents', public.provider_owing(auth.uid()), 'block_cents', public.setting_int('provider_block_owing_cents', 5000),
    'pay', public.pay_details()) into r;
  return r;
end $function$
;

-- Lead prices by job value (editable in Admin, Settings, Leads). Off until the new build is live.
insert into public.settings(key, value) values
  ('lead_1_cents', '2000'), ('lead_1_upto_cents', '500000'),
  ('lead_2_cents', '4000'), ('lead_2_upto_cents', '1500000'),
  ('lead_3_cents', '7000'), ('lead_3_upto_cents', '5000000'),
  ('lead_4_cents', '10000'), ('leads_on', 'off'), ('price_inflation_pct', '4')
on conflict (key) do nothing;
-- Note: the 'lead_prices' setting from the first draft is no longer read by anything.

-- Suburb postcodes, for tradie areas ("All of 4880") and the console.
alter table public.suburbs add column if not exists postcode text;
create index if not exists suburbs_postcode on public.suburbs (postcode);
-- Filled once on 3 Dec 2026 from the australianpostcodes.com.au CSV (fetched with pg_net into public.postcode_ref),
-- matched on suburb name and state. All 17,600 suburbs have a postcode.
