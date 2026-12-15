-- Tradie credit (16 Dec 2026, approved by Grant). Professionals top up credit in advance and each lead comes off it,
-- so nothing is billed afterwards or chased.
--   Top-ups: pay $100 → $100 credit, $250 → $275, $500 → $575 (settings 'trade_topup_packs', editable in Admin).
--   Leads: $20 for jobs up to $500, $50 up to $2,000 (settings 'lead_prices').
--   Jobs over $2,000 are for Premium only ('premium_only_over_cents'). Premium ($999 a year) pays no lead fees.
-- Leads stay switched off ('leads_on' = off) until Grant turns them on.

insert into settings(key, value) values
  ('lead_prices', '[{"upto":50000,"cents":2000},{"upto":200000,"cents":5000},{"upto":null,"cents":5000}]'),
  ('premium_only_over_cents', '200000'),
  ('trade_topup_packs', '[{"pay":10000,"credit":10000},{"pay":25000,"credit":27500},{"pay":50000,"credit":57500}]')
on conflict (key) do update set value = excluded.value;

create table if not exists trade_topups (
  id bigserial primary key,
  worker_id uuid not null references profiles(id) on delete cascade,
  reference text unique,
  pay_cents int not null check (pay_cents > 0),
  credit_cents int not null check (credit_cents >= pay_cents),
  status text not null default 'requested' check (status in ('requested', 'claimed', 'paid', 'cancelled')),
  proof_path text, paid_on date, paid_part text, paid_from text,
  created_at timestamptz not null default now(), claimed_at timestamptz, paid_at timestamptz,
  receipt_sent_at timestamptz, receipt_sent_to text
);
create index if not exists trade_topups_worker on trade_topups(worker_id);

-- Every change to a tradie's credit, one row each: + for a top-up, - for a lead.
create table if not exists trade_credit (
  id bigserial primary key,
  worker_id uuid not null references profiles(id) on delete cascade,
  delta_cents int not null,
  kind text not null check (kind in ('topup', 'lead', 'refund', 'adjust')),
  job_id uuid, topup_id bigint references trade_topups(id),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists trade_credit_worker on trade_credit(worker_id);

alter table trade_topups enable row level security;
alter table trade_credit enable row level security;
drop policy if exists trade_topups_own on trade_topups;
create policy trade_topups_own on trade_topups for select using (worker_id = auth.uid());
drop policy if exists trade_credit_own on trade_credit;
create policy trade_credit_own on trade_credit for select using (worker_id = auth.uid());

-- Leads taken from credit are already paid, so the monthly leads bill skips them.
alter table lead_charges add column if not exists prepaid boolean not null default false;

create or replace function public.trade_balance(p_worker uuid)
 returns int language sql stable security definer set search_path to 'public'
as $f$ select coalesce(sum(delta_cents), 0)::int from trade_credit where worker_id = p_worker $f$;

-- A job's value, the same figure its lead price is worked out from.
create or replace function public.job_value_cents(j jobs)
 returns int language sql stable security definer set search_path to 'public'
as $f$
  select coalesce((public.job_band(j))[2],
    (select p.mid_cents from skill_type_prices p where p.skill_type_id = any(coalesce(j.skill_type_ids, '{}'))
     order by (p.area_id = (select s.area_id from suburbs s where s.id = j.suburb_id)) desc, p.mid_cents desc limit 1))
$f$;

-- What a lead costs this tradie: nothing on Premium, otherwise its price from credit. Big jobs need Premium.
-- Takes the money and returns the amount, or stops with PREMIUM_ONLY: / TOPUP: for the app to act on.
create or replace function public.lead_take(p_worker uuid, j jobs)
 returns int language plpgsql security definer set search_path to 'public'
as $f$
declare v_price int; v_value int;
begin
  if public.is_premium(p_worker) then return 0; end if;
  v_value := public.job_value_cents(j);
  if v_value is not null and v_value > public.setting_int('premium_only_over_cents', 200000) then
    raise exception 'PREMIUM_ONLY: Jobs over % are for Premium members.', public.money_txt(public.setting_int('premium_only_over_cents', 200000));
  end if;
  v_price := public.job_lead_cents(j);
  if public.trade_balance(p_worker) < v_price then
    raise exception 'TOPUP: This lead is %. You have % in credit. Top up to get it.', public.money_txt(v_price), public.money_txt(public.trade_balance(p_worker));
  end if;
  insert into trade_credit(worker_id, delta_cents, kind, job_id, note) values (p_worker, -v_price, 'lead', j.id, coalesce(j.title, 'Lead'));
  return v_price;
end $f$;

-- Get a lead (website console): now paid from credit at the moment it's taken.
create or replace function public.get_lead(p_job uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare w workers; j jobs; v_biz text; v_amt int;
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

-- First quote on a job (phone business app): the lead comes off credit; with no credit or no Premium the quote doesn't go.
create or replace function public.lead_charge()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs; v_amt int;
begin
  if coalesce((select value from settings where key = 'leads_on'), 'off') <> 'on' or new.price_cents is null then return null; end if;
  if exists (select 1 from lead_charges where worker_id = new.worker_id and job_id = new.job_id) then return null; end if;
  select * into j from jobs where id = new.job_id;
  if not found or not j.trade then return null; end if;
  v_amt := public.lead_take(new.worker_id, j);
  insert into lead_charges(worker_id, job_id, amount_cents, job_value_cents, prepaid)
  values (new.worker_id, new.job_id, v_amt, public.job_value_cents(j), true)
  on conflict (worker_id, job_id) do nothing;
  return null;
end $function$;

-- The monthly leads bill only covers old leads that weren't paid from credit.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.lead_bills()'::regprocedure);
  n := replace(d, 'from lead_charges where order_id is null and created_at < v_cut group by worker_id',
                  'from lead_charges where order_id is null and not prepaid and created_at < v_cut group by worker_id');
  n := replace(n, 'where worker_id = r.worker_id and order_id is null and created_at < v_cut;',
                  'where worker_id = r.worker_id and order_id is null and not prepaid and created_at < v_cut;');
  if (length(n) - length(replace(n, 'not prepaid', ''))) / length('not prepaid') <> 2 then raise exception 'lead_bills: patch points not found'; end if;
  execute n;
end $m$;

-- A tradie's credit, the packs they can buy, any top-up waiting for their transfer, and recent changes.
create or replace function public.my_trade_credit()
 returns jsonb language sql stable security definer set search_path to 'public'
as $f$
  select jsonb_build_object(
    'balance', public.trade_balance(auth.uid()),
    'premium', public.is_premium(auth.uid()),
    'premium_over', public.setting_int('premium_only_over_cents', 200000),
    'packs', coalesce((select value::jsonb from settings where key = 'trade_topup_packs'), '[]'::jsonb),
    'pay', public.pay_details(),
    'open', (select to_jsonb(t) - 'proof_path' from trade_topups t where t.worker_id = auth.uid() and t.status in ('requested', 'claimed') order by t.id desc limit 1),
    'log', coalesce((select jsonb_agg(jsonb_build_object('delta', c.delta_cents, 'kind', c.kind, 'note', c.note, 'at', c.created_at) order by c.id desc)
                     from (select * from trade_credit where worker_id = auth.uid() order by id desc limit 30) c), '[]'::jsonb))
$f$;

-- Start a top-up: one of the packs, paid by bank transfer with its reference.
create or replace function public.trade_topup_request(p_pay int)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $f$
declare v_credit int; t trade_topups;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Finish your sign-up first'; end if;
  select (x->>'credit')::int into v_credit from jsonb_array_elements(coalesce((select value::jsonb from settings where key = 'trade_topup_packs'), '[]'::jsonb)) x
   where (x->>'pay')::int = p_pay limit 1;
  if v_credit is null then raise exception 'Pick one of the top-up amounts'; end if;
  update trade_topups set status = 'cancelled' where worker_id = auth.uid() and status = 'requested';
  insert into trade_topups(worker_id, pay_cents, credit_cents) values (auth.uid(), p_pay, v_credit) returning * into t;
  update trade_topups set reference = 'TU-' || t.id where id = t.id returning * into t;
  return to_jsonb(t);
end $f$;

create or replace function public.trade_topup_claim_paid(p_id bigint, p_proof text, p_paid_on date, p_paid_part text, p_paid_from text)
 returns void language plpgsql security definer set search_path to 'public'
as $f$
declare t trade_topups;
begin
  perform public.claim_check(p_proof, p_paid_on, p_paid_part, p_paid_from);
  update trade_topups set status = 'claimed', claimed_at = now(), proof_path = p_proof, paid_on = p_paid_on, paid_part = p_paid_part, paid_from = nullif(trim(p_paid_from), '')
   where id = p_id and worker_id = auth.uid() and status = 'requested' returning * into t;
  if not found then return; end if;
  perform public.alert_money_team('Tradie top-up to check', public.claim_line(t.worker_id, t.pay_cents, t.reference, 'a tradie top-up', t.paid_on, t.paid_part, t.paid_from, t.proof_path));
end $f$;

create or replace function public.trade_topup_cancel(p_id bigint)
 returns void language sql security definer set search_path to 'public'
as $f$ update trade_topups set status = 'cancelled' where id = p_id and worker_id = auth.uid() and status = 'requested' $f$;

-- Admin: the transfer has arrived, so the credit goes on.
create or replace function public.admin_trade_topup_paid(p_id bigint)
 returns void language plpgsql security definer set search_path to 'public'
as $f$
declare t trade_topups;
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  update trade_topups set status = 'paid', paid_at = now() where id = p_id and status in ('requested', 'claimed') returning * into t;
  if not found then raise exception 'That top-up is already done'; end if;
  insert into trade_credit(worker_id, delta_cents, kind, topup_id, note)
  values (t.worker_id, t.credit_cents, 'topup', t.id, 'Top-up ' || t.reference || case when t.credit_cents > t.pay_cents then format(', includes %s bonus', public.money_txt(t.credit_cents - t.pay_cents)) else '' end);
  perform public.notify(t.worker_id, 'Credit added',
    format('%s of credit is ready for leads.', public.money_txt(t.credit_cents)), '/credit', null, '{}'::jsonb);
end $f$;

-- Tradie top-ups in the admin money list, next to the other bank transfers.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_money(text)'::regprocedure);
  n := replace(d, $a$    from business_orders o join profiles p on p.id = o.customer_id join business_accounts b on b.id = o.account_id where o.status <> 'cancelled'
$a$, $a$    from business_orders o join profiles p on p.id = o.customer_id join business_accounts b on b.id = o.account_id where o.status <> 'cancelled'
    union all
    select 'tradetopup', t.id, t.reference, coalesce(w.business_name, p.full_name), 'Tradie · credit top-up by bank', public.money_txt(t.credit_cents) || ' credit', t.pay_cents, t.created_at + interval '3 days',
      case when t.status = 'claimed' then 'claimed' when t.status = 'paid' then 'paid' else 'due' end, false, t.created_at, t.paid_at
    from trade_topups t join profiles p on p.id = t.worker_id left join workers w on w.id = t.worker_id where t.status <> 'cancelled'
$a$);
  n := replace(n, $a$when 'topups' then x->>'kind' in ('topup', 'gift', 'plus', 'business')$a$, $a$when 'topups' then x->>'kind' in ('topup', 'gift', 'plus', 'business', 'tradetopup')$a$);
  if (length(n) - length(replace(n, 'tradetopup', ''))) / length('tradetopup') <> 2 then raise exception 'admin_money: patch points not found'; end if;
  execute n;

  d := pg_get_functiondef('public.money_claim(text, bigint)'::regprocedure);
  n := replace(d, $a$    when 'gift' then$a$, $a$    when 'tradetopup' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from trade_topups where id = p_id)
    when 'gift' then$a$);
  if n = d then raise exception 'money_claim: patch point not found'; end if;
  execute n;
end $m$;

-- The job list shows what a lead costs this tradie: nothing on Premium.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.available_jobs_v2()'::regprocedure);
  n := replace(d, $a$and not exists (select 1 from lead_charges c where c.job_id = j.id and c.worker_id = auth.uid()) then public.job_lead_cents(j) end,$a$,
                  $a$and not exists (select 1 from lead_charges c where c.job_id = j.id and c.worker_id = auth.uid()) then case when public.is_premium(auth.uid()) then 0 else public.job_lead_cents(j) end end,
    'premium_only', j.trade and not public.is_premium(auth.uid()) and coalesce(public.job_value_cents(j), 0) > public.setting_int('premium_only_over_cents', 200000),$a$);
  if n = d then raise exception 'available_jobs_v2: patch point not found'; end if;
  execute n;
end $m$;

grant execute on function public.my_trade_credit(), public.trade_topup_request(int), public.trade_topup_claim_paid(bigint, text, date, text, text),
  public.trade_topup_cancel(bigint), public.admin_trade_topup_paid(bigint) to authenticated;
revoke execute on function public.lead_take(uuid, jobs) from public, anon, authenticated;
