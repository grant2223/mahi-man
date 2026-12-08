-- Console: faster quoting and less work for businesses.
-- Tradies: the price that wins (from real quotes picked near them), their usual quote for each kind of job filled in
-- for them, and their past customers with a one-tap reminder. Businesses: their regulars across the whole team,
-- a monthly budget and a per-job limit for staff. Needs 20261208_business_accounts.sql first.

-- ---------- The price that wins ----------
-- Quotes customers selected for the same kind of job in the last 12 months, within 40 km of this job.
-- Falls back to the job type's price guide when there aren't 3 yet, and says which it is.
create or replace function public.price_insight(p_job uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jobs; n int; p25 int; p50 int; p75 int; st skill_types;
begin
  select * into j from jobs where id = p_job;
  if not found then return null; end if;
  -- The kind of job the customer picked (Blocked drain, Leaking tap...) carries the researched price guide.
  select * into st from skill_types where id = (j.skill_type_ids)[1];
  select count(*), percentile_disc(0.25) within group (order by o.price_cents), percentile_disc(0.5) within group (order by o.price_cents), percentile_disc(0.75) within group (order by o.price_cents)
    into n, p25, p50, p75
  from job_offers o join jobs x on x.id = o.job_id
  where o.status = 'accepted' and x.trade and o.price_cents > 0
    and (case when coalesce(array_length(j.skill_type_ids, 1), 0) > 0 then x.skill_type_ids && j.skill_type_ids else x.job_type_id = j.job_type_id end)
    and o.created_at > now() - interval '12 months' and km_between(x.suburb_id, j.suburb_id) <= 40;
  if n >= 3 then
    return jsonb_build_object('source', 'won', 'count', n, 'low', p25, 'mid', p50, 'high', p75);
  end if;
  if st.id is null or st.price_lo_cents is null then return jsonb_build_object('source', 'none', 'count', 0); end if;
  return jsonb_build_object('source', 'guide', 'count', 0, 'low', st.price_lo_cents, 'mid', st.price_mid_cents, 'high', st.price_hi_cents);
end $$;

-- ---------- Their usual quote for each kind of job ----------
create table if not exists quote_templates (
  worker_id uuid not null references profiles(id) on delete cascade,
  kind_key text not null, -- 'st:<skill type>' for a kind of job, or 'jt:<job type>' when the job has none
  price_cents int not null,
  included text,
  updated_at timestamptz not null default now(),
  primary key (worker_id, kind_key)
);
alter table quote_templates enable row level security;

create or replace function public.job_kind_key(j jobs) returns text language sql immutable as $$
  select case when coalesce(array_length(j.skill_type_ids, 1), 0) > 0 then 'st:' || (j.skill_type_ids)[1] else 'jt:' || j.job_type_id end
$$;

create or replace function public.quote_template_for(p_job uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('price_cents', q.price_cents, 'included', q.included, 'updated_at', q.updated_at)
  from quote_templates q join jobs j on q.kind_key = public.job_kind_key(j) where j.id = p_job and q.worker_id = auth.uid()
$$;

-- Saved every time they send a quote, so the next one for the same kind of job is already filled in.
create or replace function public.quote_template_save(p_job uuid, p_price_cents int, p_included text) returns void language sql security definer set search_path = public as $$
  insert into quote_templates(worker_id, kind_key, price_cents, included)
  select auth.uid(), public.job_kind_key(j), p_price_cents, nullif(trim(p_included), '') from jobs j where j.id = p_job and p_price_cents > 0
  on conflict (worker_id, kind_key) do update set price_cents = excluded.price_cents, included = excluded.included, updated_at = now()
$$;

-- ---------- Past customers, and reminding them ----------
create table if not exists customer_reminders (
  worker_id uuid not null references profiles(id) on delete cascade,
  customer_id uuid not null references profiles(id) on delete cascade,
  sent_at timestamptz not null default now(),
  note text
);
create index if not exists customer_reminders_pair on customer_reminders(worker_id, customer_id, sent_at desc);
alter table customer_reminders enable row level security;

create or replace function public.my_customers() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(c order by c->>'last_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'customer_id', j.customer_id,
      'name', split_part(p.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(p.full_name, ' ', 2), ''), 1) || '.', ''),
      'photo_path', p.photo_path, 'suburb', (select s.name from jobs x join suburbs s on s.id = x.suburb_id where x.customer_id = j.customer_id and x.worker_id = auth.uid() order by x.created_at desc limit 1),
      'jobs', count(*), 'total_cents', sum(j.price_cents),
      'last_job', (select coalesce(x.title, t.name) from jobs x left join job_types t on t.id = x.job_type_id where x.customer_id = j.customer_id and x.worker_id = auth.uid() and x.status in ('finished', 'confirmed') order by x.finished_at desc nulls last limit 1),
      'last_at', max(j.finished_at),
      'reminded_at', (select max(r.sent_at) from customer_reminders r where r.worker_id = auth.uid() and r.customer_id = j.customer_id)) c
    from jobs j join profiles p on p.id = j.customer_id
    where j.worker_id = auth.uid() and j.status in ('finished', 'confirmed') and not public.blocked_between(auth.uid(), j.customer_id)
    group by j.customer_id, p.full_name, p.photo_path) s
$$;

-- One tap: the customer gets an alert that opens this business's profile, where they can book them again. Once a month per customer.
create or replace function public.remind_customer(p_customer uuid, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if not exists (select 1 from jobs where worker_id = auth.uid() and customer_id = p_customer and status in ('finished', 'confirmed')) then raise exception 'Only customers you''ve done a job for'; end if;
  if exists (select 1 from customer_reminders where worker_id = auth.uid() and customer_id = p_customer and sent_at > now() - interval '30 days') then
    raise exception 'You reminded them in the last 30 days';
  end if;
  who := coalesce((select nullif(business_name, '') from workers where id = auth.uid()), public.first_name(auth.uid()));
  insert into customer_reminders(worker_id, customer_id, note) values (auth.uid(), p_customer, nullif(trim(p_note), ''));
  perform public.notify(p_customer, format('%s can come back', who),
    coalesce(nullif(trim(p_note), ''), format('%s did a job for you before. Book them again in a couple of taps.', who)),
    '/w/' || auth.uid(), null, '{}'::jsonb);
end $$;

-- ---------- Businesses: regulars across the whole team ----------
create or replace function public.business_regulars() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b business_accounts;
begin
  b := public.business_account_of(auth.uid());
  if b.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(r order by (r->>'jobs')::int desc, r->>'last_at' desc) from (
    select jsonb_build_object('worker_id', j.worker_id, 'name', coalesce(w.business_name, p.full_name), 'photo_path', p.photo_path,
      'rating', public.rating_of(j.worker_id), 'jobs', count(*), 'last_at', max(j.finished_at),
      'last_job', (array_agg(coalesce(j.title, '') order by j.finished_at desc nulls last))[1],
      -- Their last job for this person, posted by whoever is looking: Book again copies it, with this worker asked first.
      'my_last_job_id', (array_agg(j.id order by j.finished_at desc nulls last) filter (where j.customer_id = auth.uid()))[1],
      'online', coalesce(w.online, false)) r
    from jobs j join profiles p on p.id = j.worker_id left join workers w on w.id = j.worker_id
    where j.status in ('finished', 'confirmed') and not p.suspended
      and (j.customer_id = b.owner_id or j.customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null))
    group by j.worker_id, w.business_name, p.full_name, p.photo_path, w.online) s), '[]'::jsonb);
end $$;

-- ---------- Businesses: a monthly budget, and a limit on a staff member's job ----------
alter table business_accounts add column if not exists month_budget_cents int, add column if not exists staff_job_limit_cents int, add column if not exists budget_alerted_month date;

create or replace function public.business_save_limits(p_budget_cents int, p_staff_limit_cents int) returns void language plpgsql security definer set search_path = public as $$
begin
  update business_accounts set month_budget_cents = nullif(p_budget_cents, 0), staff_job_limit_cents = nullif(p_staff_limit_cents, 0) where owner_id = auth.uid();
  if not found then raise exception 'Only the account owner sets limits'; end if;
end $$;

-- Staff can't post a job over the limit: the owner posts those. Says so plainly, before anything is saved.
create or replace function public.business_job_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare b business_accounts;
begin
  b := public.business_account_of(new.customer_id);
  if b.id is null or b.owner_id = new.customer_id or b.staff_job_limit_cents is null or coalesce(b.until, now() - interval '1 second') < now() then return new; end if;
  if coalesce(new.price_cents, 0) > b.staff_job_limit_cents then
    raise exception 'Jobs over % need % to post them. Ask them, or lower the price.', public.money_txt(b.staff_job_limit_cents), public.first_name(b.owner_id);
  end if;
  return new;
end $$;
drop trigger if exists business_job_guard on jobs;
create trigger business_job_guard before insert on jobs for each row execute function public.business_job_guard();

-- The owner gets one alert the month their team's jobs pass the budget.
create or replace function public.business_budget_watch() returns trigger language plpgsql security definer set search_path = public as $$
declare b business_accounts; m0 timestamptz := date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'; spent int;
begin
  b := public.business_account_of(new.customer_id);
  if b.id is null or b.month_budget_cents is null or b.budget_alerted_month = (m0 at time zone 'Australia/Brisbane')::date then return null; end if;
  select coalesce(sum(price_cents), 0) into spent from jobs
   where created_at >= m0 and status <> 'cancelled'
     and (customer_id = b.owner_id or customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null));
  if spent > b.month_budget_cents then
    update business_accounts set budget_alerted_month = (m0 at time zone 'Australia/Brisbane')::date where id = b.id;
    perform public.notify(b.owner_id, 'Over your monthly budget', format('Your team has booked %s this month, over your %s budget.', public.money_txt(spent), public.money_txt(b.month_budget_cents)), '/console', null, '{}'::jsonb);
  end if;
  return null;
end $$;
drop trigger if exists business_budget_watch on jobs;
create trigger business_budget_watch after insert on jobs for each row execute function public.business_budget_watch();

grant execute on function public.price_insight(uuid), public.quote_template_for(uuid), public.quote_template_save(uuid, int, text), public.my_customers(),
  public.remind_customer(uuid, text), public.business_regulars(), public.business_save_limits(int, int) to authenticated;

-- business_mine also returns the limits and this month's spend.
do $patch$
declare d text; n text;
begin
  d := pg_get_functiondef('public.business_mine()'::regprocedure);
  n := replace(d, $a$'id', b.id, 'name', b.name, 'abn', b.abn, 'abn_only', b.abn_only, 'until', b.until,$a$,
    $a$'id', b.id, 'name', b.name, 'abn', b.abn, 'abn_only', b.abn_only, 'until', b.until,
      'budget_cents', b.month_budget_cents, 'staff_limit_cents', b.staff_job_limit_cents,$a$);
  if n = d then raise exception 'business_mine: patch point not found'; end if;
  execute n;
end $patch$;
