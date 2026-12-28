-- No commissions (Grant, 28 Dec 2026). Mahi Man takes nothing from a job: workers keep 100% and customers pay no booking
-- fee. Free under $100; $100 or more needs Plus (customer or worker). Tradies on trade jobs pay for leads, not a cut.
-- The win fee was charging helpers 10% on every accepted job (it only skipped trade jobs while leads were on).

-- 1. A worker is never charged a cut of a helper job. The win fee only ever applied to trade jobs, and with leads on not even those.
create or replace function public.trade_win_fee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_fee int; v_id bigint; v_due date := public.bne_today() + 7; v_who text; em text;
  v_pct numeric := public.setting_num('provider_fee_percent', 20); v_max int := public.setting_int('provider_fee_max_cents', 20000);
  v_rule text;
begin
  if not coalesce(new.trade, false) then return null; end if;
  if coalesce((select value from settings where key = 'leads_on'), 'off') = 'on' then return null; end if;
  if new.status = 'accepted' and old.status = 'searching' and new.worker_id is not null and not public.is_premium(new.worker_id) then
    v_fee := public.provider_fee_for(new.price_cents);
    if v_fee <= 0 then return null; end if;
    v_who := public.first_name(new.customer_id);
    v_rule := format('%s%% of the job price, never more than %s', public.pct_txt(v_pct), public.money_txt(v_max));
    insert into trade_orders(worker_id, kind, plan, jobs, amount_cents, job_id) values (new.worker_id, 'win', 'standard', 1, v_fee, new.id) returning id into v_id;
    perform public.notify(new.worker_id, 'You got the job',
      format('%s selected you. The Mahi Man fee is %s (%s). Reference TR-%s, due in 7 days.', v_who, public.money_txt(v_fee), v_rule, v_id),
      '/job/' || new.id, null, jsonb_build_object('job', new.id));
    em := public.email_of(new.worker_id);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'invoice', jsonb_build_object(
        'first', public.first_name(new.worker_id), 'name', (select full_name from profiles where id = new.worker_id), 'number', 'TR-' || v_id,
        'total_cents', v_fee, 'issued', to_char(public.bne_today(), 'FMDy FMDD Mon'), 'due', to_char(v_due, 'FMDy FMDD Mon'),
        'link', '/work?pay=fees', 'who_head', 'Customer',
        'doc_title', format('Mahi Man fee for a job: %s.', v_rule),
        'intro', format('%s selected you for %s. The Mahi Man fee is %s, %s%% of the %s job price (never more than %s). Go Premium for %s a year and keep 100%%.',
                        v_who, coalesce(new.title, 'their job'), public.money_txt(v_fee), public.pct_txt(v_pct), public.money_txt(new.price_cents), public.money_txt(v_max),
                        public.money_txt(public.setting_int('premium_year_cents', 99900))),
        'lines', jsonb_build_array(jsonb_build_object('date', to_char(public.bne_today(), 'FMDy FMDD Mon'), 'job', coalesce(new.title, 'Job'), 'who', v_who, 'cents', v_fee))));
    end if;
  end if;
  return null;
end $function$;

-- 2. A customer is never charged a booking fee while the Plus rule is on, whatever fee_mode or pilot mode says.
create or replace function public.job_fee_on_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f int; m text := public.fee_mode_now();
begin
  new.fee_rule := coalesce(new.fee_rule, public.fee_rule_now());
  if new.trade or coalesce((select value from settings where key = 'plus_rule_on'), 'off') = 'on' then
    new.fee_cents := 0; new.fee_status := 'none';
  elsif m = 'invoice' then
    select amount into f from public.fee_quote(new.customer_id, new.price_cents, new.fee_rule);
    new.fee_cents := coalesce(f, 0); new.fee_status := case when coalesce(f, 0) > 0 then 'invoice' else 'none' end;
  elsif m = 'on_choose' then
    select amount into f from public.fee_quote(new.customer_id, new.price_cents, new.fee_rule);
    new.fee_cents := coalesce(f, 0);
    new.fee_status := case when f > 0 then 'due' else 'none' end;
    if f > 0 and (select card_pm from profiles where id = new.customer_id) is null then
      raise exception 'Add a card for the booking fee';
    end if;
  end if;
  return new;
end $function$;

-- 3. Cancel the win fees already raised on helper jobs (TR-39, and TR-25 on a test account), and clear any booking fee
--    still sitting on an open helper job.
update trade_orders o set status = 'cancelled'
 where o.kind = 'win' and o.status in ('requested', 'claimed')
   and not exists (select 1 from jobs j where j.id = o.job_id and j.trade);
update jobs set fee_cents = 0, fee_status = 'none'
 where not trade and fee_status in ('invoice', 'due') and status in ('searching', 'accepted', 'in_progress', 'awaiting_payment');
