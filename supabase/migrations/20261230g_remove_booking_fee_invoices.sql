-- Mahi Man takes nothing from jobs (Grant, 30 Dec 2026). Customers and workers are free under the Plus
-- line, Plus from it; tradies pay per lead from prepaid credit or Premium. This removes the old customer booking-fee and
-- invoice system. Functions the store apps (1.0.9 and older) may still call are kept and return no fee data; internal
-- helpers, triggers and crons go. customer_fees and customer_invoices stay (empty) because old app builds still read them.
-- Cancellation fees (fees_owed, cancel_fee_cents), Plus, gifts, worker payouts, trade leads, credit, top-ups and Premium are unchanged.

-- 1. Crons: no payday invoices or invoice reminders. Plus renewals keep their own daily run.
select cron.unschedule(jobid) from cron.job where jobname in ('payday-invoices', 'invoice-reminders');
select cron.schedule('plus-renewals', '0 23 * * *', 'select public.plus_renewals();');

-- 2. Triggers and internal helpers nothing client-side calls.
drop trigger if exists job_fee_on_insert on public.jobs;
drop trigger if exists invoice_receipt on public.customer_invoices;
drop function if exists public.job_fee_on_insert();
drop function if exists public.invoice_receipt();
drop function if exists public.bill_job_fee(uuid);
drop function if exists public.unbill_job_fee(uuid);
drop function if exists public.make_payday_invoices();
drop function if exists public.invoice_reminders();
drop function if exists public.make_invoice(uuid, timestamptz);
drop function if exists public.booking_fee_for(uuid, integer);
drop function if exists public.fee_for(uuid, integer);
drop function if exists public.fee_quote(uuid, integer, jsonb);
drop function if exists public.fee_rule_now();
drop function if exists public.fee_mode_now();

-- New jobs carry no fee (the insert trigger used to fill it in).
alter table public.jobs alter column fee_cents set default 0;

-- 3. Gifts and worker payouts stay on job status changes; the booking fee billing and give-back are gone.

CREATE OR REPLACE FUNCTION public.job_fee_bill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare po worker_payouts;
begin
  if old.status is distinct from new.status then
    -- Gift first.
    if new.status = 'finished' or (new.status = 'confirmed' and old.status is distinct from 'finished') then
      perform public.pay_job_from_gift(new.id);
    end if;
    -- Gift-paid jobs: the worker is paid the Friday after the job is confirmed; nothing is paid if it's refunded.
    if new.status = 'confirmed' then
      update worker_payouts set status = 'due', due_on = public.next_friday() where job_id = new.id and status = 'held';
    elsif new.status in ('refunded', 'cancelled') then
      select * into po from worker_payouts where job_id = new.id and status = 'held';
      if found then
        update worker_payouts set status = 'cancelled' where id = po.id;
        perform public.gift_return(po.customer_id, po.amount_cents);
        insert into balance_log(user_id, delta_cents, kind, job_id, note) values (po.customer_id, po.amount_cents, 'gift', new.id, 'Back on your gift: ' || coalesce(new.title, 'your job'));
        update jobs set gift_cents = 0 where id = new.id;
      end if;
    end if;
  end if;
  return null;
end $function$;

-- Posting is held only for an unpaid cancellation fee (and the card-hold rule after the pilot), never for an invoice.
CREATE OR REPLACE FUNCTION public.job_insert_checks()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if exists (select 1 from fees_owed where payer_id = new.customer_id and payee_id is not null and status = 'open') then
    raise exception 'Pay the cancellation fee you owe first. It''s at the top of your home screen.';
  end if;
  if public.payments_live() and (select prepay_required from profiles where id = new.customer_id) and new.status = 'searching' then
    new.status := 'awaiting_payment';
  end if;
  return new;
end $function$;

-- A job is posted with no fee. In the pilot it goes straight out; after it, the card hold decides (awaiting_payment).
CREATE OR REPLACE FUNCTION public.create_job(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamp with time zone, p_details text, p_media jsonb, p_price_cents integer DEFAULT NULL::integer, p_invited uuid[] DEFAULT '{}'::uuid[], p_open_after_minutes integer DEFAULT NULL::integer, p_included text[] DEFAULT '{}'::text[], p_excluded text[] DEFAULT '{}'::text[], p_skills integer[] DEFAULT '{}'::integer[], p_budget_min_cents integer DEFAULT NULL::integer, p_budget_max_cents integer DEFAULT NULL::integer, p_pay_method text DEFAULT NULL::text, p_urgent boolean DEFAULT false, p_title text DEFAULT NULL::text, p_extra_categories integer[] DEFAULT '{}'::integer[], p_price_unit text DEFAULT 'fixed'::text, p_unit_price_cents integer DEFAULT NULL::integer, p_unit_qty numeric DEFAULT 1, p_ask_price boolean DEFAULT false)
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
  v_title := nullif(left(trim(coalesce(p_title, '')), 60), '');
  if v_title is null then
    select string_agg(k.name, ', ' order by k.sort, k.name) into v_title from skills k where k.id = any(v_sk);
    v_title := coalesce(nullif(v_title, ''), public.job_title(p_details));
  end if;
  v_fee := 0;
  insert into jobs(price_unit, unit_price_cents, unit_qty, customer_id, job_type_id, suburb_id, address, notes, details, title, asap, start_at, price_cents, fee_cents, status, searching_at, invited, open_at, included, excluded, skill_ids,
                   trade, budget_min_cents, budget_max_cents, pay_method, extra_categories, ask_price)
  values (case when not v_ask and coalesce(p_price_unit, 'fixed') in ('hour','day','visit') and p_unit_price_cents is not null then p_price_unit else 'fixed' end,
          case when not v_ask and coalesce(p_price_unit, 'fixed') in ('hour','day','visit') then p_unit_price_cents end,
          case when v_ask then 1 else greatest(least(coalesce(p_unit_qty, 1), 1000), 0.5) end,
          auth.uid(), p_job_type, p_suburb, trim(p_address), coalesce(p_notes,''), trim(p_details), v_title, p_asap,
          case when p_asap then now() else p_start_at end, v_price, v_fee,
          case when v_pilot or v_trade then 'searching'::job_status else 'awaiting_payment'::job_status end,
          case when v_pilot or v_trade then now() else null end,
          case when v_trade then '{}'::uuid[] else v_inv end,
          case when v_trade or cardinality(v_inv) = 0 then null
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

-- Raising the price no longer works out a fee.
CREATE OR REPLACE FUNCTION public.raise_job_price(p_job uuid, p_add_cents integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found or j.status <> 'searching' then raise exception 'Only an open job can change its price'; end if;
  if j.trade then raise exception 'Businesses send their own price'; end if;
  if p_add_cents < 500 or p_add_cents > 50000 then raise exception 'Add between $5 and $500'; end if;
  j.price_cents := j.price_cents + p_add_cents;
  if j.price_unit = 'hour' and coalesce(j.unit_qty, 0) > 0 then
    j.unit_price_cents := round(j.price_cents / j.unit_qty)::int;
  end if;
  update jobs set price_cents = j.price_cents, unit_price_cents = j.unit_price_cents where id = p_job;
  if j.quote_cap is not null and j.closes_at is not null and j.closes_at <= now() then
    update jobs set closes_at = public.reply_window_end(j, now()), decide_by = public.reply_window_end(j, now()) + interval '48 hours'
     where id = p_job returning * into j;
  end if;
  perform public.notify_new_job(j);
  return j.price_cents;
end $function$;

-- Cancelling: the cancellation fee is unchanged; there is never a booking fee to keep or give back.
CREATE OR REPLACE FUNCTION public.cancel_preview(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid();
  if not found then raise exception 'Job not found'; end if;
  return public.cancel_terms_for(j) || jsonb_build_object('worker', case when j.worker_id is null then null else public.first_name(j.worker_id) end,
    'eta_at', j.eta_at, 'eta_reason', j.eta_reason, 'booking_fee_cents', 0,
    'card', (select case when card_pm is null then null else initcap(card_brand) || ' ' || card_last4 end from profiles where id = auth.uid()),
    'payments_live', public.payments_live(),
    'posted_at', coalesce(j.searching_at, j.created_at),
    'cancels_30', public.customer_cancels_30(auth.uid()),
    'cancel_limit', public.setting_int('customer_free_cancels_30', 3),
    'pause_days', public.setting_int('customer_cancel_pause_days', 7));
end $function$;

-- 4. Kept for old app builds, now with no fee or invoice data.
CREATE OR REPLACE FUNCTION public.my_payments()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'mode', 'off',
    'card_live', public.payments_live(),
    'rates', jsonb_build_object('payg', 0, 'payg_min', 0, 'payg_max', 0,
       'topup', 0, 'topup_min', 0, 'bonus', 0,
       'plus', 0, 'plus_min', 0, 'plus_max', 0, 'plus_cents', public.setting_int('plus_cents', 2700), 'plus_year', public.setting_int('plus_year_cents', 27000),
       'auto_topup', 0, 'auto_below', 0),
    'balance', public.balance_of(p.id), 'gift_balance', public.gift_balance(p.id),
    'gift_from', (select string_agg(distinct g.from_name, ', ') from gift_cards g where g.redeemed_by = p.id and g.status = 'paid' and g.expires_at > now() and g.amount_cents > g.used_cents),
    'plan', 'now', 'payday', p.payday, 'anchor', null,
    'plus_until', p.plus_until, 'senior', p.senior_plus, 'business', public.is_business(p.id),
    'plus_order', (select jsonb_build_object('id', o.id, 'reference', o.reference, 'amount', o.amount_cents, 'months', o.months, 'status', o.status)
       from plus_orders o where o.customer_id = p.id and o.status in ('requested', 'claimed') order by o.created_at desc limit 1), 'plus_renew', p.plus_renew, 'auto_topup', p.auto_topup,
    'card', case when p.card_pm is null then null else initcap(p.card_brand) || ' ending ' || p.card_last4 end,
    'pay', public.pay_details(),
    'next', jsonb_build_object('total', 0, 'lines', '[]'::jsonb),
    'invoices', '[]'::jsonb,
    'log', coalesce((select jsonb_agg(x order by x->>'at' desc) from (select jsonb_build_object('delta', b.delta_cents, 'kind', b.kind, 'note', b.note, 'at', b.created_at) x
       from balance_log b where b.user_id = p.id order by b.created_at desc limit 20) s), '[]'::jsonb),
    'topups', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'reference', t.reference, 'amount', t.amount_cents, 'status', t.status, 'created_at', t.created_at) order by t.created_at desc)
       from topups t where t.customer_id = p.id and t.via = 'bank' and t.status in ('requested', 'claimed')), '[]'::jsonb),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'amount', g.amount_cents, 'to', g.to_name, 'status', g.status, 'send_by', g.send_by,
       'send_on', g.send_on, 'sent_at', g.sent_at, 'redeemed', g.redeemed_by is not null) order by g.created_at desc)
       from gift_cards g where g.buyer_id = p.id and g.status <> 'cancelled'), '[]'::jsonb))
  from profiles p where p.id = auth.uid()
$function$;

create or replace function public.invoice_detail(p_id bigint)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$ select null::jsonb $function$;

create or replace function public.invoice_claim_paid(p_id bigint, p_proof text, p_paid_on date, p_paid_part text, p_paid_from text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$ begin return; end $function$;

create or replace function public.set_payment_plan(p_plan text, p_payday integer, p_anchor date)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$ begin return; end $function$;

create or replace function public.admin_invoice_set(p_id bigint, p_status text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.topup_request(p_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t topups; v_ok int[];
begin
  raise exception 'Top-ups have ended.';
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select coalesce(array_agg(trim(x)::int), '{5000,10000,25000}') into v_ok
    from unnest(string_to_array((select value from settings where key = 'topup_amounts'), ',')) x where trim(x) ~ '^\d+$';
  if not (p_amount = any(v_ok)) then raise exception 'Select one of the top-up amounts'; end if;
  if (select count(*) from topups where customer_id = auth.uid() and via = 'bank' and status in ('requested', 'claimed')) >= 3 then
    raise exception 'You have top-ups waiting. Pay one of those first.';
  end if;
  insert into topups(customer_id, amount_cents, via) values (auth.uid(), p_amount, 'bank') returning * into t;
  return jsonb_build_object('id', t.id, 'reference', t.reference, 'amount', t.amount_cents, 'pay', public.pay_details());
end $function$;

CREATE OR REPLACE FUNCTION public.payment_history(p_kind text DEFAULT 'all'::text, p_period text DEFAULT 'all'::text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
with me as (select auth.uid() uid),
fy as (select make_date(extract(year from (now() at time zone 'Australia/Brisbane') - interval '6 months')::int, 7, 1) s),
win as (
  select case p_period
    when '90' then now() - interval '90 days'
    when 'fy' then (select s from fy)::timestamp at time zone 'Australia/Brisbane'
    when 'lfy' then ((select s from fy) - interval '1 year')::timestamp at time zone 'Australia/Brisbane'
    else '-infinity'::timestamptz end lo,
  case p_period when 'lfy' then (select s from fy)::timestamp at time zone 'Australia/Brisbane' else 'infinity'::timestamptz end hi),
rows as (
  -- Credit used and credit given back (top-ups come from their own table below)
  select case b.kind when 'fee' then 'fee' when 'gift_job' then 'gift_job' else 'credit' end kind, b.id::text id,
    case when b.kind in ('fee','gift_job') then coalesce(b.note, 'Your job') when b.kind = 'gift' then coalesce(b.note, 'Gift card') else coalesce(b.note, 'Credit added') end title,
    b.created_at at_, abs(b.delta_cents) amount, case when b.delta_cents < 0 then 'out' else 'in' end flow, 'done' status,
    case when b.kind = 'gift_job' or b.kind = 'gift' then 'gift' else 'credit' end via, null::text ref,
    case b.kind when 'fee' then 'Fee from credit' when 'gift_job' then 'Paid from your gift' when 'gift' then 'Added to your credit' else 'Credit back to you' end note
  from balance_log b, me where b.user_id = me.uid and b.kind <> 'topup'
  union all
  select 'topup', t.id::text, 'Top-up', coalesce(t.paid_at, t.claimed_at, t.created_at),
    case when t.status = 'paid' then coalesce(t.credit_cents, t.amount_cents) else t.amount_cents end, 'in',
    case when t.status = 'paid' then 'done' else 'checking' end, t.via, t.reference,
    case when t.status = 'paid' and coalesce(t.credit_cents, t.amount_cents) > t.amount_cents
      then format('$%s + $%s bonus', to_char(t.amount_cents/100.0,'FM999990.##'), to_char((t.credit_cents - t.amount_cents)/100.0,'FM999990.##'))
      when t.status = 'paid' then case t.via when 'card' then 'Card' else 'Bank transfer' end else 'Bank transfer' end
  from topups t, me where t.customer_id = me.uid and t.status in ('claimed','paid')
  union all
  select 'plus', o.id::text, 'Mahi Man Plus', coalesce(o.paid_at, o.claimed_at, o.created_at), o.amount_cents, 'paid',
    case when o.status = 'paid' then 'done' else 'checking' end, coalesce(o.via, 'bank'), o.reference,
    case when o.months = 12 then '1 year' else o.months || ' months' end || ', ' || case o.via when 'card' then 'Card' else 'Bank transfer' end
  from plus_orders o, me where o.customer_id = me.uid and o.status in ('claimed','paid')
  union all
  select 'gift', g.id::text, 'Gift card for ' || g.to_name, coalesce(g.paid_at, g.created_at), g.amount_cents, 'paid',
    case when g.status = 'claimed' then 'checking' else 'done' end, coalesce(g.via, 'bank'), g.reference,
    case g.via when 'card' then 'Card' else 'Bank transfer' end
  from gift_cards g, me where g.buyer_id = me.uid and g.status not in ('requested','cancelled')
)
select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'title', title, 'at', at_, 'amount', amount, 'flow', flow,
  'status', status, 'via', via, 'ref', ref, 'note', note) order by at_ desc), '[]'::jsonb)
from (select r.* from rows r, win
  where r.at_ >= win.lo and r.at_ < win.hi
    and (p_kind = 'all' or (p_kind = 'fee' and r.kind = 'fee') or (p_kind = 'topup' and r.kind in ('topup','credit')) or (p_kind = 'plus' and r.kind = 'plus') or (p_kind = 'gift' and r.kind in ('gift','gift_job')))
  order by r.at_ desc limit greatest(1, least(coalesce(p_limit, 50), 1000))) x;
$function$;

CREATE OR REPLACE FUNCTION public.money_claim(p_kind text, p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((case p_kind
    when 'topup' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from topups where id = p_id)
    when 'plus' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from plus_orders where id = p_id)
    when 'business' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from business_orders where id = p_id)
    when 'tradetopup' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from trade_topups where id = p_id)
    when 'gift' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from gift_cards where id = p_id)
    when 'tradie' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from trade_orders where id = p_id)
  end), '{}'::jsonb);
$function$;

CREATE OR REPLACE FUNCTION public.upsell_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'month', to_char(now() at time zone 'Australia/Brisbane', 'YYYY-MM'),
    'jobs_month', (select count(*) from jobs j where j.customer_id = auth.uid() and j.created_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane' and j.status not in ('awaiting_payment')),
    'fees_month_cents', 0,
    'plus', public.is_plus(auth.uid()) or public.is_senior(auth.uid()),
    'plus_cents', public.setting_int('plus_cents', 825), 'plus_year_cents', public.setting_int('plus_year_cents', 9900), 'plus_jobs', public.setting_int('plus_upsell_jobs', 2),
    'work_month_cents', (select coalesce(sum(j.price_cents), 0) from jobs j where j.worker_id = auth.uid() and j.accepted_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane' and j.status <> 'cancelled'),
    'work_fees_month_cents', (select coalesce(sum(o.amount_cents), 0) from trade_orders o where o.worker_id = auth.uid() and o.kind = 'win' and o.status <> 'cancelled' and o.created_at >= date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'),
    'premium', public.is_premium(auth.uid()),
    'premium_cents', public.setting_int('premium_year_cents', 99900), 'premium_after_cents', public.setting_int('premium_upsell_cents', 48500),
    'owing_cents', public.provider_owing(auth.uid()), 'block_cents', public.setting_int('provider_block_owing_cents', 5000))
$function$;

CREATE OR REPLACE FUNCTION public.business_jobs()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); b business_accounts;
begin
  b := public.business_account_of(me);
  if b.id is null then raise exception 'No business account'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', j.id, 'job', coalesce(j.title, t.name), 'suburb', s.name, 'status', j.status, 'trade', j.trade,
      'posted_by', public.first_name(j.customer_id), 'mine', j.customer_id = me,
      'worker', case when j.worker_id is null then null else coalesce(w.business_name, wp.full_name) end,
      'worker_photo', wp.photo_path, 'cover_path', (select m.path from job_media m where m.job_id = j.id and m.kind = 'photo' order by m.sort limit 1),
      'on_way', j.on_way_at is not null and j.arrived_at is null, 'arrived', j.arrived_at is not null, 'repeat', j.repeat_id is not null,
      'when', coalesce(j.start_at, j.created_at), 'asap', j.asap, 'posted_at', j.created_at, 'cents', j.price_cents,
      'replies', (select count(*) from job_offers o where o.job_id = j.id and o.status = 'pending'),
      'closed', j.status = 'searching' and j.closes_at is not null and j.closes_at <= now(),
      'fee_saved_cents', 0)
      order by j.created_at desc)
    from jobs j left join job_types t on t.id = j.job_type_id left join suburbs s on s.id = j.suburb_id
    left join workers w on w.id = j.worker_id left join profiles wp on wp.id = j.worker_id
    where j.created_at > now() - interval '90 days'
      and (j.customer_id = me or (b.owner_id = me and (j.customer_id = b.owner_id or j.customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null))))), '[]'::jsonb);
end $function$;

-- 5. Admin: no customer invoices in Money, the overview or revenue.
CREATE OR REPLACE FUNCTION public.admin_money(p_view text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare allr jsonb; rows jsonb; m timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane';
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  with all_rows as (
    select 'topup' kind, t.id, t.reference ref, p.full_name who, 'Customer, top-up by bank' what, '' item, t.amount_cents amount, t.created_at + interval '3 days' due,
      case when t.status = 'claimed' then 'claimed' when t.status = 'paid' then 'paid' else 'due' end state, false paused, t.created_at created, t.paid_at paid_at
    from topups t join profiles p on p.id = t.customer_id where t.via = 'bank' and t.status <> 'cancelled'
    union all
    select 'gift', g.id, g.reference, coalesce(p.full_name, g.from_name), 'Gift card by bank', 'For ' || g.to_name, g.amount_cents, g.created_at + interval '3 days',
      case when g.status = 'claimed' then 'claimed' when g.status = 'paid' then 'paid' else 'due' end, false, g.created_at, g.paid_at
    from gift_cards g left join profiles p on p.id = g.buyer_id where g.via = 'bank' and g.status <> 'cancelled'
    union all
    select 'plus', o.id, o.reference, p.full_name, 'Customer, Plus by bank', o.months || ' months', o.amount_cents, o.created_at + interval '3 days',
      case when o.status = 'claimed' then 'claimed' when o.status = 'paid' then 'paid' else 'due' end, false, o.created_at, o.paid_at
    from plus_orders o join profiles p on p.id = o.customer_id where o.status <> 'cancelled'
    union all
    select 'business', o.id, o.reference, coalesce(b.name, p.full_name), 'Customer, Business by bank', '12 months', o.amount_cents, o.created_at + interval '3 days',
      case when o.status = 'claimed' then 'claimed' when o.status = 'paid' then 'paid' else 'due' end, false, o.created_at, o.paid_at
    from business_orders o join profiles p on p.id = o.customer_id join business_accounts b on b.id = o.account_id where o.status <> 'cancelled'
    union all
    select 'tradetopup', t.id, t.reference, coalesce(w.business_name, p.full_name), 'Tradie, credit top-up by bank', public.money_txt(t.credit_cents) || ' credit', t.pay_cents, t.created_at + interval '3 days',
      case when t.status = 'claimed' then 'claimed' when t.status = 'paid' then 'paid' else 'due' end, false, t.created_at, t.paid_at
    from trade_topups t join profiles p on p.id = t.worker_id left join workers w on w.id = t.worker_id where t.status <> 'cancelled'
    union all
    select 'tradie', o.id, 'TR-' || o.id, coalesce(w.business_name, p.full_name), 'Worker, ' || case when o.kind = 'plan' then case when o.launch then 'Premium for life, launch offer' when o.billing = 'year' then 'Premium, yearly' else 'Premium, monthly' end when o.kind = 'lead' then coalesce(o.note, 'Leads') when o.kind = 'win' then 'Fee for a job won' when o.kind = 'offer' then coalesce((select f.name from trade_offers f where f.id = o.offer_id), 'Offer') else o.jobs || ' jobs' end, '',
      o.amount_cents, o.created_at + interval '7 days', case when o.status = 'paid' then 'paid' when o.status = 'claimed' then 'claimed' else 'due' end, false, o.created_at, o.paid_at
    from trade_orders o join profiles p on p.id = o.worker_id left join workers w on w.id = o.worker_id where o.status in ('requested', 'claimed', 'paid')
    union all
    select 'partner', v.id, 'PA-' || v.id, pa.business_name, case when v.kind = 'feature' then 'Featured offer, ' || case when pa.owner_id is not null then 'member' else 'partner' end else 'Partner, ' || initcap(pa.plan) end, to_char(v.period_start, 'Mon YYYY'),
      v.amount_cents, (v.period_start + 7)::timestamptz, case when v.status = 'paid' then 'paid' else 'due' end, false, v.created_at, v.paid_at
    from partner_invoices v join partners pa on pa.id = v.partner_id where v.status <> 'cancelled'
  )
  select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('state', case when r.state = 'due' and r.due < now() then 'late' else r.state end)), '[]'::jsonb)
    into allr from all_rows r;

  select coalesce(jsonb_agg(x || public.money_claim(x->>'kind', (x->>'id')::bigint)
           order by (x->>'state' = 'claimed') desc, (x->>'state' = 'late') desc, (x->>'due')::timestamptz), '[]'::jsonb)
    into rows from jsonb_array_elements(allr) x
  where case p_view when 'open' then x->>'state' in ('due', 'late', 'claimed') when 'late' then x->>'state' = 'late' when 'paid' then x->>'state' = 'paid'
                    when 'topups' then x->>'kind' in ('topup', 'gift', 'plus', 'business', 'tradetopup') else true end;

  return jsonb_build_object('rows', rows,
    'due_week',   (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' in ('due', 'claimed') and (x->>'due')::timestamptz >= now() and (x->>'due')::timestamptz < now() + interval '7 days'),
    'due_week_n', (select count(*) from jsonb_array_elements(allr) x where x->>'state' in ('due', 'claimed') and (x->>'due')::timestamptz >= now() and (x->>'due')::timestamptz < now() + interval '7 days'),
    'late',       (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' = 'late'),
    'late_n',     (select count(*) from jsonb_array_elements(allr) x where x->>'state' = 'late'),
    'paid_month', (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' = 'paid' and (x->>'paid_at')::timestamptz >= m),
    'paid_month_n', (select count(*) from jsonb_array_elements(allr) x where x->>'state' = 'paid' and (x->>'paid_at')::timestamptz >= m));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_overview(p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz constant text := 'Australia/Brisbane';
  today date := (now() at time zone tz)::date;
  n int := greatest(1, least(coalesce(p_days, 7), 90));
  cur_from timestamptz := (today - (n - 1))::timestamp at time zone tz;
  prev_from timestamptz := (today - (2 * n - 1))::timestamp at time zone tz;
  day_start timestamptz := today::timestamp at time zone tz;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'now', jsonb_build_object(
      'waiting', (select count(*) from jobs_real where status = 'searching'),
      'longest_min', (select floor(extract(epoch from now() - min(searching_at)) / 60) from jobs_real where status = 'searching'),
      'underway', (select count(*) from jobs_real where status in ('accepted', 'in_progress', 'finished')),
      'on_way', (select count(*) from jobs_real where status = 'accepted' and on_way_at is not null and arrived_at is null),
      'online', (select count(*) from workers_real where online and approved and not coalesce(suspended, false)),
      'approved', (select count(*) from workers_real where approved and not coalesce(suspended, false)),
      'today_gmv', (select coalesce(sum(price_cents + coalesce(extra_cents, 0)), 0) from jobs_real where finished_at >= day_start and status not in ('cancelled', 'refunded')),
      'today_jobs', (select count(*) from jobs_real where finished_at >= day_start and status not in ('cancelled', 'refunded')),
      'users', (select count(*) from profiles_real), 'workers', (select count(*) from workers_real)),
    'todo', jsonb_build_object(
      'ids', (select count(*) from id_checks where status = 'pending'),
      'ids_oldest_h', (select floor(extract(epoch from now() - min(created_at)) / 3600) from id_checks where status = 'pending'),
      'licences', (select count(*) from worker_credentials where status = 'pending'),
      'reports', (select count(*) from reports where status = 'open'),
      'disputes', (select count(*) from incidents where not resolved),
      'fees', (select count(*) from fees_owed where status = 'open'),
      'strikes', (select count(*) from workers_real where needs_review),
      'tradies', (select count(*) from trade_orders where status = 'requested'),
      'partners', (select count(*) from partners where status = 'applied'),
      'claimed', (select count(*) from topups where status = 'claimed') + (select count(*) from gift_cards where status = 'claimed'),
      'payouts', (select count(*) from worker_payouts where status = 'due'),
      'payouts_cents', (select coalesce(sum(amount_cents), 0) from worker_payouts where status = 'due')),
    'cur', admin_period(cur_from, now()),
    'prev', admin_period(prev_from, cur_from),
    'days', (select jsonb_agg(admin_period(dd::timestamp at time zone tz, (dd + 1)::timestamp at time zone tz) || jsonb_build_object('day', dd) order by dd)
             from generate_series(today - 29, today, interval '1 day') g(x), lateral (select x::date dd) z),
    'targets', jsonb_build_object(
      'fill', setting_int('target_fill_pct'), 'wait', setting_int('target_wait_minutes'),
      'repeat', setting_int('target_repeat_pct'), 'cancel', setting_int('target_cancel_pct')));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_period(f timestamp with time zone, t timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with d as (
    select * from jobs_real where finished_at >= f and finished_at < t and status not in ('cancelled', 'refunded')
  ), s as (
    select * from jobs_real where searching_at >= f and searching_at < t and status <> 'searching'
  ), a as (
    select * from jobs_real where accepted_at >= f and accepted_at < t
  ), c as (
    select distinct customer_id from d
  )
  select jsonb_build_object(
    'done', (select count(*) from d),
    'cancelled', (select count(*) from jobs_real where cancelled_at >= f and cancelled_at < t and status = 'cancelled'),
    'gmv', (select coalesce(sum(price_cents + coalesce(extra_cents, 0)), 0) from d),
    'revenue', (select coalesce(sum(amount_cents), 0) from trade_orders where status = 'paid' and paid_at >= f and paid_at < t)
             + (select coalesce(sum(amount_cents), 0) from partner_invoices where status = 'paid' and paid_at >= f and paid_at < t),
    'fill', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where accepted_at is not null) / count(*)) end from s),
    'wait', (select round(avg(extract(epoch from accepted_at - searching_at) / 60)::numeric, 1) from a where searching_at is not null),
    'repeat', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where exists (
                 select 1 from jobs_real p where p.customer_id = c.customer_id and p.finished_at < f and p.status not in ('cancelled', 'refunded'))) / count(*)) end from c),
    'signups', (select count(*) from profiles_real pr join auth.users u on u.id = pr.id where u.created_at >= f and u.created_at < t),
    'signup_workers', (select count(*) from profiles_real pr join auth.users u on u.id = pr.id where u.created_at >= f and u.created_at < t and exists (select 1 from workers_real w where w.id = pr.id)),
    'signup_customers', (select count(*) from profiles_real pr join auth.users u on u.id = pr.id where u.created_at >= f and u.created_at < t and not exists (select 1 from workers_real w where w.id = pr.id)),
    'cancel', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where status = 'cancelled') / count(*)) end from a)
  );
$function$;

CREATE OR REPLACE FUNCTION public.admin_receipt(p_kind text, p_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  return case p_kind when 'plus' then (select proof_path from plus_orders where id = p_id)
                     when 'topup' then (select proof_path from topups where id = p_id)
                     when 'gift' then (select proof_path from gift_cards where id = p_id) end;
end $function$;

-- 6. The fee settings are gone (pilot_mode stays: it still decides cash or bank versus a card hold).
delete from public.settings where key in ('fee_mode', 'fee_percent', 'booking_fee_percent', 'booking_fee_min_cents', 'booking_fee_max_cents', 'invoice_due_days', 'invoice_pause_days');
