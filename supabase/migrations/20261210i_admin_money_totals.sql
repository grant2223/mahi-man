-- Admin > Invoices: the three totals at the top (Due this week, Overdue, Paid this month) now count every kind of
-- invoice in the list (business, Plus, worker fees, partners, top-ups, gift cards), not only customer job invoices.
-- Before, a $599 business invoice due in 3 days was in the list but missing from "Due this week".
create or replace function public.admin_money(p_view text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare allr jsonb; rows jsonb; m timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane';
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
    select 'business', o.id, o.reference, coalesce(b.name, p.full_name), 'Customer · Business by bank', '12 months', o.amount_cents, o.created_at + interval '3 days',
      case when o.status = 'claimed' then 'claimed' when o.status = 'paid' then 'paid' else 'due' end, false, o.created_at, o.paid_at
    from business_orders o join profiles p on p.id = o.customer_id join business_accounts b on b.id = o.account_id where o.status <> 'cancelled'
    union all
    select 'tradie', o.id, 'TR-' || o.id, coalesce(w.business_name, p.full_name), 'Worker, ' || case when o.kind = 'plan' then case when o.launch then 'Premium for life, launch offer' when o.billing = 'year' then 'Premium, yearly' else 'Premium, monthly' end when o.kind = 'lead' then coalesce(o.note, 'Leads') when o.kind = 'win' then 'Fee for a job won' when o.kind = 'offer' then coalesce((select f.name from trade_offers f where f.id = o.offer_id), 'Offer') else o.jobs || ' jobs' end, '',
      o.amount_cents, o.created_at + interval '7 days', case when o.status = 'paid' then 'paid' when o.status = 'claimed' then 'claimed' else 'due' end, false, o.created_at, o.paid_at
    from trade_orders o join profiles p on p.id = o.worker_id left join workers w on w.id = o.worker_id where o.status in ('requested', 'claimed', 'paid')
    union all
    select 'partner', v.id, 'PA-' || v.id, pa.business_name, 'Partner · ' || initcap(pa.plan), to_char(v.period_start, 'Mon YYYY'),
      v.amount_cents, (v.period_start + 7)::timestamptz, case when v.status = 'paid' then 'paid' else 'due' end, false, v.created_at, v.paid_at
    from partner_invoices v join partners pa on pa.id = v.partner_id where v.status <> 'cancelled'
  )
  -- Every row once, with "late" worked out for every kind (anything still due after its due date), so the list and the totals agree.
  select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('state', case when r.state = 'due' and r.due < now() then 'late' else r.state end)), '[]'::jsonb)
    into allr from all_rows r;

  select coalesce(jsonb_agg(x || public.money_claim(x->>'kind', (x->>'id')::bigint)
           order by (x->>'state' = 'claimed') desc, (x->>'state' = 'late') desc, (x->>'due')::timestamptz), '[]'::jsonb)
    into rows from jsonb_array_elements(allr) x
  where case p_view when 'open' then x->>'state' in ('due', 'late', 'claimed') when 'late' then x->>'state' = 'late' when 'paid' then x->>'state' = 'paid'
                    when 'topups' then x->>'kind' in ('topup', 'gift', 'plus', 'business') else true end;

  return jsonb_build_object('rows', rows,
    'due_week',   (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' in ('due', 'claimed') and (x->>'due')::timestamptz >= now() and (x->>'due')::timestamptz < now() + interval '7 days'),
    'due_week_n', (select count(*) from jsonb_array_elements(allr) x where x->>'state' in ('due', 'claimed') and (x->>'due')::timestamptz >= now() and (x->>'due')::timestamptz < now() + interval '7 days'),
    'late',       (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' = 'late'),
    'late_n',     (select count(*) from jsonb_array_elements(allr) x where x->>'state' = 'late'),
    'paid_month', (select coalesce(sum((x->>'amount')::bigint), 0) from jsonb_array_elements(allr) x where x->>'state' = 'paid' and (x->>'paid_at')::timestamptz >= m),
    'paid_month_n', (select count(*) from jsonb_array_elements(allr) x where x->>'state' = 'paid' and (x->>'paid_at')::timestamptz >= m));
end $function$;
