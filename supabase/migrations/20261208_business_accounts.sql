-- Mahi Man for Business: one yearly plan for a business. The owner and their staff post and select on one account,
-- with no booking fees on any job, a statement for every month (every job and every worker's ABN), and an
-- ABN-only switch so their jobs only go to workers with a valid ABN. Paid by bank transfer like Plus.

insert into settings(key, value) values ('business_seats', '5') on conflict (key) do nothing;

create table if not exists business_accounts (
  id bigserial primary key,
  owner_id uuid not null unique references profiles(id) on delete cascade,
  name text,
  abn text,
  abn_only boolean not null default false,
  until timestamptz,
  created_at timestamptz not null default now()
);

-- Staff, added by email by the owner. Linked to their Mahi Man account as soon as one with that email exists.
create table if not exists business_members (
  account_id bigint not null references business_accounts(id) on delete cascade,
  email text not null,
  profile_id uuid references profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (account_id, email)
);
create unique index if not exists business_members_profile on business_members(profile_id) where profile_id is not null;
create unique index if not exists business_members_email on business_members(lower(email));

create table if not exists business_orders (
  id bigserial primary key,
  account_id bigint not null references business_accounts(id) on delete cascade,
  customer_id uuid not null references profiles(id) on delete cascade,
  amount_cents int not null,
  reference text,
  status text not null default 'requested' check (status in ('requested', 'claimed', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz, paid_at timestamptz,
  proof_path text, paid_on date, paid_part text, paid_from text,
  receipt_sent_at timestamptz, receipt_sent_to text
);

-- Only reached through the functions below.
alter table business_accounts enable row level security;
alter table business_members enable row level security;
alter table business_orders enable row level security;

-- The business someone posts for: the one they own, or the one they're staff on.
create or replace function public.business_account_of(p uuid) returns business_accounts language sql stable security definer set search_path = public as $$
  select b.* from business_accounts b
  where b.owner_id = p or exists (select 1 from business_members m where m.account_id = b.id and m.profile_id = p)
  order by (b.owner_id = p) desc limit 1
$$;

create or replace function public.is_business(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select b.until > now() from public.business_account_of(p) b where b.id is not null), false)
$$;

-- What the Business screen shows. Links any staff invite waiting for this person's email first.
create or replace function public.business_mine() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); em text; b business_accounts; o business_orders;
begin
  if me is null then raise exception 'Sign in first'; end if;
  em := lower((select email from auth.users where id = me));
  if em is not null then
    update business_members set profile_id = me where lower(email) = em and profile_id is null;
  end if;
  b := public.business_account_of(me);
  if b.id is not null and b.owner_id = me then
    select * into o from business_orders where account_id = b.id and status in ('requested', 'claimed') order by created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'price', public.setting_int('business_year_cents', 59900),
    'seats', public.setting_int('business_seats', 5),
    'pay', public.pay_details(),
    'account', case when b.id is null then null else jsonb_build_object(
      'id', b.id, 'name', b.name, 'abn', b.abn, 'abn_only', b.abn_only, 'until', b.until,
      'active', coalesce(b.until > now(), false), 'owner', b.owner_id = me, 'owner_name', (select full_name from profiles where id = b.owner_id),
      'staff', coalesce((select jsonb_agg(jsonb_build_object('email', m.email, 'name', p.full_name, 'joined', m.profile_id is not null) order by m.added_at)
        from business_members m left join profiles p on p.id = m.profile_id where m.account_id = b.id), '[]'::jsonb)) end,
    'order', case when o.id is null then null else jsonb_build_object('id', o.id, 'reference', o.reference, 'amount', o.amount_cents, 'status', o.status) end);
end $$;

-- The owner's business details. Creates the account the first time.
create or replace function public.business_save(p_name text, p_abn text, p_abn_only boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a text := nullif(regexp_replace(coalesce(p_abn, ''), '\D', '', 'g'), '');
begin
  if me is null then raise exception 'Sign in first'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Add your business name'; end if;
  if a is not null and not public.abn_ok(a) then raise exception 'That ABN isn''t valid. Check the 11 digits.'; end if;
  if exists (select 1 from business_members where profile_id = me) then raise exception 'You''re staff on another business account'; end if;
  insert into business_accounts(owner_id, name, abn, abn_only) values (me, trim(p_name), a, coalesce(p_abn_only, false))
  on conflict (owner_id) do update set name = excluded.name, abn = excluded.abn, abn_only = excluded.abn_only;
end $$;

create or replace function public.business_add_staff(p_email text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b business_accounts; em text := lower(trim(coalesce(p_email, ''))); pid uuid;
begin
  select * into b from business_accounts where owner_id = me;
  if b.id is null then raise exception 'Save your business details first'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email doesn''t look right'; end if;
  if em = lower((select email from auth.users where id = me)) then raise exception 'That''s your own email'; end if;
  if (select count(*) from business_members where account_id = b.id) + 1 >= public.setting_int('business_seats', 5) then
    raise exception 'Your plan has % people, you included. Remove someone to add another.', public.setting_int('business_seats', 5);
  end if;
  if exists (select 1 from business_members where lower(email) = em) then raise exception 'That person is already on a business account'; end if;
  select id into pid from auth.users where lower(email) = em;
  if pid is not null and exists (select 1 from business_accounts where owner_id = pid) then raise exception 'That person owns their own business account'; end if;
  insert into business_members(account_id, email, profile_id) values (b.id, em, pid);
  if pid is not null then
    perform public.notify(pid, 'You''re on a business account', format('%s added you to %s on Mahi Man. Jobs you post have no booking fees.', public.first_name(me), coalesce(b.name, 'their business')), '/business/account', null, '{}'::jsonb);
  end if;
end $$;

create or replace function public.business_remove_staff(p_email text) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from business_members m using business_accounts b
  where m.account_id = b.id and b.owner_id = auth.uid() and lower(m.email) = lower(trim(p_email));
end $$;

-- Pay for a year by bank transfer, the same way as Plus.
create or replace function public.business_request() returns jsonb language plpgsql security definer set search_path = public as $$
declare b business_accounts; o business_orders;
begin
  select * into b from business_accounts where owner_id = auth.uid();
  if b.id is null then raise exception 'Save your business details first'; end if;
  select * into o from business_orders where account_id = b.id and status in ('requested', 'claimed') order by created_at desc limit 1;
  if not found then
    insert into business_orders(account_id, customer_id, amount_cents) values (b.id, auth.uid(), public.setting_int('business_year_cents', 59900)) returning * into o;
    update business_orders set reference = 'BIZ-' || lpad(o.id::text, 4, '0') where id = o.id returning * into o;
  end if;
  return jsonb_build_object('id', o.id, 'reference', o.reference, 'amount', o.amount_cents, 'status', o.status, 'pay', public.pay_details());
end $$;

-- "I've paid": the plan is on for 24 hours while the money team checks the transfer.
create or replace function public.business_claim(p_id bigint, p_proof text, p_paid_on date, p_paid_part text, p_paid_from text) returns void language plpgsql security definer set search_path = public as $$
declare o business_orders;
begin
  perform public.claim_check(p_proof, p_paid_on, p_paid_part, p_paid_from);
  update business_orders set status = 'claimed', claimed_at = now(), proof_path = p_proof, paid_on = p_paid_on, paid_part = p_paid_part, paid_from = nullif(trim(p_paid_from), '')
   where id = p_id and customer_id = auth.uid() and status = 'requested' returning * into o;
  if not found then return; end if;
  update business_accounts set until = now() + interval '24 hours' where id = o.account_id and (until is null or until < now() + interval '24 hours');
  perform public.alert_money_team('Business payment to check', public.claim_line(o.customer_id, o.amount_cents, o.reference, 'Mahi Man for Business', o.paid_on, o.paid_part, o.paid_from, o.proof_path));
end $$;

create or replace function public.admin_business_paid(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare o business_orders; v_until timestamptz;
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  update business_orders set status = 'paid', paid_at = now() where id = p_id and status in ('requested', 'claimed') returning * into o;
  if not found then raise exception 'That Business order is already done'; end if;
  select until into v_until from business_accounts where id = o.account_id;
  update business_accounts set until = case
      when v_until is null or v_until < now() or (o.claimed_at is not null and v_until <= o.claimed_at + interval '24 hours 5 minutes') then now()
      else v_until end + interval '12 months'
   where id = o.account_id;
  perform public.money_receipt('business', o.id);
  perform public.notify(o.customer_id, 'Payment received',
    format('Confirmed. Mahi Man for Business is on until %s. Your receipt is in your email.', to_char((select until from business_accounts where id = o.account_id) at time zone 'Australia/Brisbane', 'FMDD Mon YYYY')),
    '/business/account', null, '{}'::jsonb);
end $$;

create or replace function public.admin_business_not_received(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare o business_orders;
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  update business_orders set status = 'cancelled' where id = p_id and status in ('requested', 'claimed') returning * into o;
  if not found then raise exception 'That Business order is already done'; end if;
  update business_accounts set until = now()
   where id = o.account_id and until is not null and o.claimed_at is not null and until <= o.claimed_at + interval '24 hours 5 minutes';
  perform public.notify(o.customer_id, 'We couldn''t find your Business payment',
    format('We didn''t receive your transfer for %s, so Mahi Man for Business has been switched off. If you have paid, email hello@mahiman.app with your receipt.', o.reference),
    '/business/account', null, jsonb_build_object('email', 'Business payment'));
end $$;

-- The month's statement: every job the owner and their staff posted, who did it and their ABN. Owner only.
create or replace function public.business_statement(p_month date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b business_accounts; m0 timestamptz; m1 timestamptz;
begin
  select * into b from business_accounts where owner_id = auth.uid();
  if b.id is null then raise exception 'Only the account owner sees the statement'; end if;
  m0 := date_trunc('month', p_month)::timestamp at time zone 'Australia/Brisbane';
  m1 := (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Australia/Brisbane';
  return jsonb_build_object('business', b.name, 'abn', b.abn, 'month', to_char(p_month, 'FMMonth YYYY'),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object(
        'date', coalesce(j.finished_at, j.start_at, j.created_at), 'job', coalesce(j.title, t.name), 'suburb', s.name,
        'posted_by', public.first_name(j.customer_id), 'worker', coalesce(w.business_name, wp.full_name), 'abn', w.abn,
        'cents', j.price_cents, 'paid_by', j.pay_method, 'status', j.status) order by coalesce(j.finished_at, j.start_at, j.created_at))
      from jobs j left join job_types t on t.id = j.job_type_id left join suburbs s on s.id = j.suburb_id
      left join workers w on w.id = j.worker_id left join profiles wp on wp.id = j.worker_id
      where (j.customer_id = b.owner_id or j.customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null))
        and j.worker_id is not null and j.status in ('accepted', 'in_progress', 'finished', 'confirmed')
        and coalesce(j.finished_at, j.start_at, j.created_at) >= m0 and coalesce(j.finished_at, j.start_at, j.created_at) < m1), '[]'::jsonb));
end $$;

grant execute on function public.business_mine(), public.business_save(text, text, boolean), public.business_add_staff(text), public.business_remove_staff(text),
  public.business_request(), public.business_claim(bigint, text, date, text, text), public.business_statement(date),
  public.admin_business_paid(bigint), public.admin_business_not_received(bigint) to authenticated;


-- The business's jobs for the console: the last 90 days, newest first. The owner sees everyone's, staff see their own.
-- fee_saved_cents is the booking fee the job would have had without Business (the live rule), so the owner sees what the plan saves.
create or replace function public.business_jobs() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); b business_accounts; r jsonb := fee_rule_now();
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
      'fee_saved_cents', case when j.trade or coalesce(j.price_cents, 0) <= 0 then 0 else
        least(greatest(round(j.price_cents * (r->>'pct')::numeric / 100)::int, coalesce((r->>'min')::int, 0)), coalesce((r->>'max')::int, 2147483647)) end)
      order by j.created_at desc)
    from jobs j left join job_types t on t.id = j.job_type_id left join suburbs s on s.id = j.suburb_id
    left join workers w on w.id = j.worker_id left join profiles wp on wp.id = j.worker_id
    where j.created_at > now() - interval '90 days'
      and (j.customer_id = me or (b.owner_id = me and (j.customer_id = b.owner_id or j.customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null))))), '[]'::jsonb);
end $$;
grant execute on function public.business_jobs() to authenticated;

-- Existing functions, each changed by one addition. Each is checked so a mismatch stops the whole migration.
do $patch$
declare d text; n text;
begin
  -- No booking fee for anyone on an active business account.
  d := pg_get_functiondef('public.fee_quote(uuid, integer, jsonb)'::regprocedure);
  n := replace(d, $a$if public.is_plus(p) then return query select 0, 0::numeric, 'plus'::text; return; end if;$a$,
    $a$if public.is_plus(p) then return query select 0, 0::numeric, 'plus'::text; return; end if;
  if public.is_business(p) then return query select 0, 0::numeric, 'business'::text; return; end if;$a$);
  if n = d then raise exception 'fee_quote: patch point not found'; end if;
  execute n;

  -- ABN-only businesses: their jobs only go to workers with a valid ABN.
  d := pg_get_functiondef('public.worker_eligible(workers, jobs)'::regprocedure);
  n := replace(d, $a$and j.customer_id <> w.id and public.can_be_paid(w)$a$,
    $a$and j.customer_id <> w.id and public.can_be_paid(w)
    and (public.abn_ok(w.abn) or not coalesce((select b.abn_only and b.until > now() from public.business_account_of(j.customer_id) b where b.id is not null), false))$a$);
  if n = d then raise exception 'worker_eligible: patch point not found'; end if;
  execute n;

  -- The app knows to show "Free" for the booking fee.
  d := pg_get_functiondef('public.my_payments()'::regprocedure);
  n := replace(d, $a$'plus_until', p.plus_until, 'senior', p.senior_plus,$a$, $a$'plus_until', p.plus_until, 'senior', p.senior_plus, 'business', public.is_business(p.id),$a$);
  if n = d then raise exception 'my_payments: patch point not found'; end if;
  execute n;

  -- Business orders in the admin money list, next to Plus.
  d := pg_get_functiondef('public.admin_money(text)'::regprocedure);
  n := replace(d, $a$    from plus_orders o join profiles p on p.id = o.customer_id where o.status <> 'cancelled'
$a$, $a$    from plus_orders o join profiles p on p.id = o.customer_id where o.status <> 'cancelled'
    union all
    select 'business', o.id, o.reference, coalesce(b.name, p.full_name), 'Customer · Business by bank', '12 months', o.amount_cents, o.created_at + interval '3 days',
      case when o.status = 'claimed' then 'claimed' when o.status = 'paid' then 'paid' else 'due' end, false, o.created_at, o.paid_at
    from business_orders o join profiles p on p.id = o.customer_id join business_accounts b on b.id = o.account_id where o.status <> 'cancelled'
$a$);
  n := replace(n, $a$when 'topups' then r.kind in ('topup', 'gift', 'plus')$a$, $a$when 'topups' then r.kind in ('topup', 'gift', 'plus', 'business')$a$);
  n := replace(n, $a$+ (select coalesce(sum(amount_cents), 0) from plus_orders where status = 'paid' and paid_at >= m),$a$,
    $a$+ (select coalesce(sum(amount_cents), 0) from plus_orders where status = 'paid' and paid_at >= m)
                + (select coalesce(sum(amount_cents), 0) from business_orders where status = 'paid' and paid_at >= m),$a$);
  n := replace(n, $a$+ (select count(*) from plus_orders where status = 'paid' and paid_at >= m));$a$,
    $a$+ (select count(*) from plus_orders where status = 'paid' and paid_at >= m)
                + (select count(*) from business_orders where status = 'paid' and paid_at >= m));$a$);
  if (length(n) - length(replace(n, 'business_orders', ''))) / length('business_orders') <> 3 then raise exception 'admin_money: patch points not found'; end if;
  execute n;

  d := pg_get_functiondef('public.money_claim(text, bigint)'::regprocedure);
  n := replace(d, $a$    when 'gift' then$a$, $a$    when 'business' then (select jsonb_build_object('proof', proof_path, 'paid_on', paid_on, 'paid_part', paid_part, 'paid_from', paid_from, 'claimed_at', claimed_at, 'receipt_sent_at', receipt_sent_at, 'receipt_sent_to', receipt_sent_to) from business_orders where id = p_id)
    when 'gift' then$a$);
  if n = d then raise exception 'money_claim: patch point not found'; end if;
  execute n;

  d := pg_get_functiondef('public.money_receipt(text, bigint)'::regprocedure);
  n := replace(d, $a$  elsif p_kind = 'gift' then$a$, $a$  elsif p_kind = 'business' then select customer_id, reference, amount_cents, 'Mahi Man for Business, 12 months', paid_at into who, ref, amt, what, paid from business_orders where id = p_id;
  elsif p_kind = 'gift' then$a$);
  n := replace(n, $a$when 'plus' then 'plus_orders' when 'tradie'$a$, $a$when 'plus' then 'plus_orders' when 'business' then 'business_orders' when 'tradie'$a$);
  if (length(n) - length(replace(n, 'business_orders', ''))) / length('business_orders') <> 2 then raise exception 'money_receipt: patch points not found'; end if;
  execute n;
end $patch$;
