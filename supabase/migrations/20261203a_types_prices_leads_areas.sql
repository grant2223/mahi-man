-- Types of work, price guide, pay per lead, tradie areas by postcode.
-- Live app safe: everything new is additive, empty for existing users, and leads stay off until settings.leads_on = 'on'.

-- 1. Types of work under each trade, each carrying its researched price guide.
create table if not exists skill_types(
  id serial primary key,
  skill_id int not null references skills(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  active boolean not null default true,
  price_lo_cents int, price_mid_cents int, price_hi_cents int,
  price_note text, price_source text, price_url text,
  mid_estimated boolean not null default false,
  price_area text not null default 'Cairns',
  price_checked_on date default current_date,
  price_uplifted_on date,
  unique (skill_id, name),
  check (price_lo_cents is null or (price_lo_cents <= price_mid_cents and price_mid_cents <= price_hi_cents))
);
alter table skill_types enable row level security;
create policy skill_types_read on skill_types for select using (true);
grant select on skill_types to anon, authenticated;

create table if not exists worker_skill_types(
  worker_id uuid not null references workers(id) on delete cascade,
  type_id int not null references skill_types(id) on delete cascade,
  primary key (worker_id, type_id)
);
alter table worker_skill_types enable row level security;
create policy wst_own on worker_skill_types for select using (worker_id = auth.uid());

alter table jobs add column if not exists skill_type_ids int[] not null default '{}';

insert into settings(key, value) values
  ('leads_on','off'),
  ('lead_prices','[{"upto":500000,"cents":2000},{"upto":1500000,"cents":4000},{"upto":5000000,"cents":7000},{"upto":null,"cents":10000}]'),
  ('price_inflation_pct','4')
on conflict (key) do nothing;

-- Tradie ticks what they do.
create or replace function public.my_skill_types() returns int[] language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(type_id order by type_id), '{}') from worker_skill_types where worker_id = auth.uid()
$$;
create or replace function public.save_skill_types(p_skill int, p_types int[]) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Finish your sign-up first'; end if;
  delete from worker_skill_types x using skill_types t where x.worker_id = auth.uid() and t.id = x.type_id and t.skill_id = p_skill;
  insert into worker_skill_types(worker_id, type_id)
  select auth.uid(), t.id from skill_types t where t.skill_id = p_skill and t.active and t.id = any(coalesce(p_types, '{}'))
  on conflict do nothing;
end $$;
grant execute on function public.my_skill_types(), public.save_skill_types(int, int[]) to authenticated;

-- 2. Only tradies who ticked the type of work get the job. Jobs without types (every job today) match as before.
create or replace function public.trade_fit(w workers, j jobs) returns boolean language sql stable security definer set search_path to 'public' as $$
  select not j.trade or (
    public.is_tradie(w.id)
    and coalesce(w.abn, '') <> '' and coalesce(trim(w.business_name), '') <> ''
    and w.business_kind is not null and coalesce(w.business_address, '') <> ''
    and exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade and k.id = any(j.skill_ids))
    and (cardinality(coalesce(j.skill_type_ids, '{}')) = 0
         or exists (select 1 from worker_skill_types x where x.worker_id = w.id and x.type_id = any(j.skill_type_ids))))
$$;

-- 3. The job's level and types are on it from the moment it's inserted, so the first alerts go to the right tradies.
create or replace function public.job_extras() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare x jsonb := nullif(current_setting('mm.job_extra', true), '')::jsonb;
begin
  if x is null then return new; end if;
  if x ? 'priority' then new.priority := x->>'priority'; end if;
  if x ? 'kind' then new.kind := x->>'kind'; end if;
  if nullif(trim(coalesce(x->>'size', '')), '') is not null then new.size := trim(x->>'size'); end if;
  if nullif(trim(coalesce(x->>'access', '')), '') is not null then new.access := trim(x->>'access'); end if;
  if x ? 'women_only' then new.women_only := (x->>'women_only')::boolean; end if;
  if x ? 'types' then new.skill_type_ids := coalesce(array(select (jsonb_array_elements_text(x->'types'))::int), '{}'); end if;
  return new;
end $$;
create trigger job_extras before insert on jobs for each row execute function job_extras();

create or replace function public.create_job_v3(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamptz, p_details text, p_media jsonb,
  p_price_cents integer, p_invited uuid[], p_open_after_minutes integer, p_included text[], p_excluded text[], p_skills integer[], p_budget_min_cents integer, p_budget_max_cents integer,
  p_pay_method text, p_urgent boolean, p_title text, p_extra_categories integer[], p_price_unit text, p_unit_price_cents integer, p_unit_qty numeric,
  p_priority text default 'good', p_kind text default null, p_size text default null, p_access text default null, p_women_only boolean default false, p_skill_types integer[] default '{}')
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false); j jobs; v_types int[];
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select what matters most'; end if;
  if p_priority = 'best' and not public.is_plus(auth.uid()) then raise exception 'Top quality is for Plus members'; end if;
  if v_women and not exists (select 1 from profiles where id = auth.uid() and gender = 'woman') then v_women := false; end if;
  v_types := coalesce(array(select t.id from skill_types t where t.active and t.id = any(coalesce(p_skill_types, '{}')) and t.skill_id = any(coalesce(p_skills, '{}'))), '{}');
  perform set_config('mm.job_extra', jsonb_build_object('priority', coalesce(p_priority, 'good'), 'kind', p_kind, 'size', p_size, 'access', p_access,
    'women_only', v_women, 'types', to_jsonb(v_types))::text, true);
  v_id := public.create_job(p_job_type, p_suburb, p_address, p_notes, p_asap, p_start_at, p_details, p_media, p_price_cents, p_invited, p_open_after_minutes,
    p_included, p_excluded, p_skills, p_budget_min_cents, p_budget_max_cents, p_pay_method, p_urgent, p_title, p_extra_categories, p_price_unit, p_unit_price_cents, p_unit_qty);
  perform set_config('mm.job_extra', '', true);
  update jobs set quote_cap = greatest(5, least(8, coalesce((select c.quote_cap from job_types t join categories c on c.id = t.category_id where t.id = p_job_type), 5)))
   where id = v_id returning * into j;
  update jobs set closes_at = public.reply_window_end(j, coalesce(j.searching_at, now())) where id = v_id returning * into j;
  update jobs set decide_by = j.closes_at + interval '48 hours' where id = v_id;
  return v_id;
end $$;
grant execute on function public.create_job_v3(integer, integer, text, text, boolean, timestamptz, text, jsonb, integer, uuid[], integer, text[], text[], integer[], integer, integer, text, boolean, text, integer[], text, integer, numeric, text, text, text, text, boolean, integer[]) to authenticated;

-- 4. The customer's price range for the job: the price guide of the type they picked, cut to the level they chose.
create or replace function public.job_band(j jobs) returns int[] language sql stable security definer set search_path to 'public' as $$
  select case coalesce(j.priority, 'good')
    when 'good' then array[t.price_lo_cents, t.price_mid_cents]
    when 'better' then array[t.price_mid_cents, (t.price_mid_cents + t.price_hi_cents) / 2]
    else array[(t.price_mid_cents + t.price_hi_cents) / 2, t.price_hi_cents] end
  from skill_types t where t.id = any(coalesce(j.skill_type_ids, '{}')) and t.price_lo_cents is not null
  order by t.price_hi_cents desc limit 1
$$;

-- 5. Pay per lead. A tradie pays when they send a quote on a trade job; priced by job value; billed once a month; no refunds.
create or replace function public.lead_price_cents(p_value int) returns int language sql stable security definer set search_path to 'public' as $$
  select coalesce((select (e->>'cents')::int from jsonb_array_elements((select value from settings where key = 'lead_prices')::jsonb) e
                   where p_value is not null and (e->>'upto' is null or p_value <= (e->>'upto')::int) order by coalesce((e->>'upto')::bigint, 9e15) limit 1),
                  (select (e->>'cents')::int from jsonb_array_elements((select value from settings where key = 'lead_prices')::jsonb) e limit 1), 2000)
$$;
create or replace function public.job_lead_cents(j jobs) returns int language sql stable security definer set search_path to 'public' as $$
  select public.lead_price_cents((public.job_band(j))[2])
$$;

create table if not exists lead_charges(
  id bigserial primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  amount_cents int not null check (amount_cents > 0),
  job_value_cents int,
  created_at timestamptz not null default now(),
  order_id bigint references trade_orders(id),
  unique (worker_id, job_id)
);
alter table lead_charges enable row level security;
create policy lead_charges_own on lead_charges for select using (worker_id = auth.uid());

create or replace function public.lead_charge() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare j jobs;
begin
  if coalesce((select value from settings where key = 'leads_on'), 'off') <> 'on' or new.price_cents is null then return null; end if;
  select * into j from jobs where id = new.job_id;
  if not found or not j.trade then return null; end if;
  insert into lead_charges(worker_id, job_id, amount_cents, job_value_cents)
  values (new.worker_id, new.job_id, public.job_lead_cents(j), (public.job_band(j))[2])
  on conflict (worker_id, job_id) do nothing;
  return null;
end $$;
create trigger lead_charge after insert or update of price_cents on job_offers for each row execute function lead_charge();


create or replace function public.provider_owing(p_worker uuid) returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(amount_cents), 0)::int from trade_orders where worker_id = p_worker and kind in ('win', 'lead') and status = 'requested'
$$;

-- One bill a month for last month's leads.
create or replace function public.lead_bills() returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; v_id bigint; v_month text; em text; v_due date := public.bne_today() + 14;
begin
  for r in select worker_id, count(*) n, sum(amount_cents)::int total, min(created_at) first_at
           from lead_charges where order_id is null and created_at < date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane'
           group by worker_id loop
    v_month := to_char(r.first_at at time zone 'Australia/Brisbane', 'FMMonth YYYY');
    insert into trade_orders(worker_id, kind, plan, jobs, amount_cents, note) values (r.worker_id, 'lead', 'standard', r.n, r.total, format('Leads for %s', v_month)) returning id into v_id;
    update lead_charges set order_id = v_id where worker_id = r.worker_id and order_id is null and created_at < date_trunc('month', now() at time zone 'Australia/Brisbane') at time zone 'Australia/Brisbane';
    perform public.notify(r.worker_id, format('Your leads bill for %s', v_month),
      format('%s %s, %s. Reference TR-%s, due in 14 days.', r.n, case when r.n = 1 then 'lead' else 'leads' end, public.money_txt(r.total), v_id), '/work?pay=fees', null, '{}'::jsonb);
    em := public.email_of(r.worker_id);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'invoice', jsonb_build_object(
        'first', public.first_name(r.worker_id), 'name', (select full_name from profiles where id = r.worker_id), 'number', 'TR-' || v_id,
        'total_cents', r.total, 'issued', to_char(public.bne_today(), 'FMDy FMDD Mon'), 'due', to_char(v_due, 'FMDy FMDD Mon'),
        'link', '/work?pay=fees', 'who_head', 'Job',
        'doc_title', format('Mahi Man leads for %s.', v_month),
        'intro', format('Your leads for %s: %s %s.', v_month, r.n, case when r.n = 1 then 'lead' else 'leads' end),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('date', to_char(c.created_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon'),
                   'job', coalesce(j.title, 'Job'), 'who', coalesce(s.name, ''), 'cents', c.amount_cents) order by c.created_at)
                 from lead_charges c left join jobs j on j.id = c.job_id left join suburbs s on s.id = j.suburb_id where c.order_id = v_id), '[]'::jsonb)));
    end if;
  end loop;
end $$;
select cron.schedule('lead-bills', '20 22 * * *', 'select public.lead_bills()');

-- What a tradie has spent on leads (this month and past bills).
create or replace function public.my_leads() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'on', coalesce((select value from settings where key = 'leads_on'), 'off') = 'on',
    'prices', (select value from settings where key = 'lead_prices')::jsonb,
    'month_cents', coalesce((select sum(amount_cents) from lead_charges where worker_id = auth.uid() and order_id is null), 0),
    'month_count', (select count(*) from lead_charges where worker_id = auth.uid() and order_id is null),
    'items', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'cents', c.amount_cents, 'job', coalesce(j.title, 'Job'), 'suburb', s.name, 'billed', c.order_id is not null) order by c.created_at desc)
              from (select * from lead_charges where worker_id = auth.uid() order by created_at desc limit 60) c left join jobs j on j.id = c.job_id left join suburbs s on s.id = j.suburb_id), '[]'::jsonb))
$$;
grant execute on function public.my_leads() to authenticated;

-- Trade jobs pay for the lead instead of a fee on the win, once leads are on.
create or replace function public.trade_win_fee() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_fee int; v_id bigint; v_due date := public.bne_today() + 7; v_who text; em text;
  v_pct numeric := public.setting_num('provider_fee_percent', 20); v_max int := public.setting_int('provider_fee_max_cents', 20000);
  v_rule text;
begin
  if new.trade and coalesce((select value from settings where key = 'leads_on'), 'off') = 'on' then return null; end if;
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
        'intro', format('%s selected you for %s. The Mahi Man fee is %s, %s%% of the %s job price (never more than %s). Go Premium for %s a month and keep 100%%.',
                        v_who, coalesce(new.title, 'their job'), public.money_txt(v_fee), public.pct_txt(v_pct), public.money_txt(new.price_cents), public.money_txt(v_max),
                        public.money_txt(public.setting_int('premium_month_cents', 9700))),
        'lines', jsonb_build_array(jsonb_build_object('date', to_char(public.bne_today(), 'FMDy FMDD Mon'), 'job', coalesce(new.title, 'Job'), 'who', v_who, 'cents', v_fee))));
    end if;
  end if;
  return null;
end $function$;

-- Leads show the customer's price range, the types of work and what the lead costs.
create or replace function public.available_jobs_v2() returns setof jsonb language sql stable security definer set search_path to 'public' as $$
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
                       and not exists (select 1 from lead_charges c where c.job_id = j.id and c.worker_id = auth.uid()) then public.job_lead_cents(j) end)
  from public.available_jobs() a join jobs j on j.id = a.id
$$;

-- 6. Tradie areas: a radius plus suburbs or whole postcodes added on top.
create table if not exists worker_extra_suburbs(
  worker_id uuid not null references workers(id) on delete cascade,
  suburb_id int not null references suburbs(id) on delete cascade,
  primary key (worker_id, suburb_id)
);
alter table worker_extra_suburbs enable row level security;
create policy wes_own on worker_extra_suburbs for select using (worker_id = auth.uid());

create or replace function public.worker_eligible(w workers, j jobs) returns boolean language sql stable security definer set search_path to 'public' as $function$
  select w.approved and not w.suspended and not w.needs_review and w.base_suburb_id is not null and j.customer_id <> w.id and public.can_be_paid(w)
    and (not j.women_only or exists (select 1 from profiles p where p.id = w.id and p.gender = 'woman'))
    and not exists (select 1 from skills k where k.id = any(j.skill_ids) and k.credential_type_id is not null
                    and not public.has_credential(w.id, k.credential_type_id))
    and case
      when w.id = any(j.invited) then true
      else (w.online or j.trade)
        and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
        and (not (select needs_insurance from job_types where id = j.job_type_id) or j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not (select needs_vehicle from job_types where id = j.job_type_id) or w.has_vehicle)
        and (not (select needs_driver from job_types where id = j.job_type_id) or public.has_credential(w.id, public.driver_type()))
        and (km_between(w.base_suburb_id, j.suburb_id) <=
              case when j.boosted or j.searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
                   then greatest(w.radius_km, least(w.radius_km * 2, setting_int('widen_max_km', 50)))
                   else w.radius_km end
             or exists (select 1 from worker_extra_suburbs x where x.worker_id = w.id and x.suburb_id = j.suburb_id))
    end
$function$;

create or replace function public.area_find(p_q text) returns table(id int, name text, postcode text, state text, km numeric) language sql stable security definer set search_path to 'public' as $$
  with me as (select s.lat, s.lng from workers w join suburbs s on s.id = w.base_suburb_id where w.id = auth.uid()),
  q as (select nullif(trim(coalesce(p_q, '')), '') t)
  select s.id, s.name, s.postcode, a.state,
    case when me.lat is null then null else round((111.32 * sqrt(power(s.lat - me.lat, 2) + power((s.lng - me.lng) * cos(radians(me.lat)), 2)))::numeric, 0) end
  from suburbs s join areas a on a.id = s.area_id cross join q left join me on true
  where q.t is not null and (s.postcode = q.t or s.name ilike q.t || '%')
  order by case when s.postcode = q.t then 0 else 1 end, 5 nulls last, s.name
  limit 30
$$;
create or replace function public.my_areas() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('radius_km', w.radius_km, 'base', (select jsonb_build_object('id', s.id, 'name', s.name, 'postcode', s.postcode) from suburbs s where s.id = w.base_suburb_id),
    'extra', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'postcode', s.postcode) order by s.postcode, s.name)
                       from worker_extra_suburbs x join suburbs s on s.id = x.suburb_id where x.worker_id = w.id), '[]'::jsonb))
  from workers w where w.id = auth.uid()
$$;
create or replace function public.save_extra_areas(p_suburbs int[]) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Finish your sign-up first'; end if;
  if cardinality(coalesce(p_suburbs, '{}')) > 300 then raise exception 'That''s too many areas. Keep it under 300 suburbs'; end if;
  delete from worker_extra_suburbs where worker_id = auth.uid();
  insert into worker_extra_suburbs(worker_id, suburb_id) select auth.uid(), s.id from suburbs s where s.id = any(coalesce(p_suburbs, '{}')) on conflict do nothing;
end $$;
grant execute on function public.area_find(text), public.my_areas(), public.save_extra_areas(int[]) to authenticated;

-- 7. Price guide upkeep: Admin edits, a yearly inflation uplift on 1 July, and a dated source on every row.
create or replace function public.admin_price_save(p_id int, p_name text, p_lo int, p_mid int, p_hi int, p_note text, p_source text, p_url text, p_active boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_lo is null or p_mid is null or p_hi is null or p_lo > p_mid or p_mid > p_hi or p_lo < 0 then raise exception 'Low, typical and high must go up in order'; end if;
  update skill_types set name = coalesce(nullif(trim(p_name), ''), name), price_lo_cents = p_lo, price_mid_cents = p_mid, price_hi_cents = p_hi,
    price_note = nullif(trim(coalesce(p_note, '')), ''), price_source = nullif(trim(coalesce(p_source, '')), ''), price_url = nullif(trim(coalesce(p_url, '')), ''),
    active = coalesce(p_active, active), price_checked_on = current_date, mid_estimated = false
  where id = p_id;
end $$;
create or replace function public.admin_price_add(p_skill int, p_name text, p_lo int, p_mid int, p_hi int, p_note text, p_source text, p_url text)
returns int language plpgsql security definer set search_path to 'public' as $$
declare v int;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Add a name'; end if;
  if p_lo is null or p_mid is null or p_hi is null or p_lo > p_mid or p_mid > p_hi then raise exception 'Low, typical and high must go up in order'; end if;
  insert into skill_types(skill_id, name, sort, price_lo_cents, price_mid_cents, price_hi_cents, price_note, price_source, price_url)
  values (p_skill, trim(p_name), coalesce((select max(sort) + 1 from skill_types where skill_id = p_skill), 1), p_lo, p_mid, p_hi,
          nullif(trim(coalesce(p_note, '')), ''), nullif(trim(coalesce(p_source, '')), ''), nullif(trim(coalesce(p_url, '')), ''))
  returning id into v;
  return v;
end $$;
create or replace function public.price_guide_uplift() returns void language plpgsql security definer set search_path to 'public' as $$
declare f numeric := 1 + public.setting_num('price_inflation_pct', 4) / 100.0;
begin
  update skill_types set price_lo_cents = (round(price_lo_cents * f / 500.0) * 500)::int, price_mid_cents = (round(price_mid_cents * f / 500.0) * 500)::int,
    price_hi_cents = (round(price_hi_cents * f / 500.0) * 500)::int, price_uplifted_on = current_date
  where price_lo_cents is not null and (price_checked_on is null or price_checked_on < current_date - 180);
end $$;
select cron.schedule('price-guide-uplift', '0 15 30 6 *', 'select public.price_guide_uplift()');
grant execute on function public.admin_price_save(int, text, int, int, int, text, text, text, boolean), public.admin_price_add(int, text, int, int, int, text, text, text) to authenticated;
insert into skill_types(skill_id,name,sort,price_lo_cents,price_mid_cents,price_hi_cents,price_note,price_source,price_url,mid_estimated) values
(110,'Roof leak repair',1,27000,54000,86500,'Minor leak, per job','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(110,'Gutters and downpipes',2,237500,377500,540000,'Whole house, single storey','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(110,'Metal roof restoration',3,377500,700000,1080000,'Clean, treat rust, recoat','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(110,'Tile roof restoration',4,432500,810000,1190000,'Clean, re-bed and re-point, recoat','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(110,'New metal roof',5,1510000,2375000,3240000,'Full re-roof, single storey','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(110,'Tile roof replacement',6,1650000,2400000,3600000,'About 150 m², incl. strip-off','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',true),
(110,'Roof inspection',7,21500,38000,54000,'Inspection and report','What''s The Damage, Roofing Cost Cairns (verified Dec 2026)','https://whatsthedamage.com.au/roofing-cost-cairns/',false),
(49,'Power points',1,16000,21500,32500,'One new power point','What''s The Damage, Electrician Cost Australia, national x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost/',false),
(49,'Lights and ceiling fans',2,16000,28000,43000,'One ceiling fan','What''s The Damage, Electrician Cost Brisbane, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost-brisbane/',true),
(49,'Safety switch',3,16000,25000,38000,'One safety switch','What''s The Damage, Electrician Cost Australia, national x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost/',false),
(49,'Switchboard upgrade',4,97000,243000,378000,'Single phase','What''s The Damage, Electrician Cost Australia, national x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost/',false),
(49,'Fault finding',5,14000,22500,32500,'Call-out and first hour','What''s The Damage, Electrician Cost Australia, national x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost/',true),
(192,'Smoke alarms',1,32500,48500,81000,'3 alarms, supplied and fitted','What''s The Damage, Electrician Cost Australia, national x1.08 for Cairns (2026)','https://whatsthedamage.com.au/electrician-cost/',false),
(190,'Home EV charger',1,108000,216000,324000,'Wall charger, supplied and installed','What''s The Damage, EV Charger Installation Cost, national x1.08 (Oct 2026)','https://whatsthedamage.com.au/electrician-cost/ev-charger-installation/',false),
(191,'Solar panels',1,432000,648000,918000,'6.6 kW system','What''s The Damage, Solar Cost Brisbane, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/solar-cost-brisbane/',false),
(191,'Battery',2,865000,1190000,1620000,'10 to 13 kWh, installed','What''s The Damage, Solar Battery Calculator, Cairns row (Nov 2026)','https://whatsthedamage.com.au/solar-battery-calculator/',false),
(191,'Panel clean or health check',3,16000,27000,43000,'Per visit','What''s The Damage, Solar Cost Brisbane, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/solar-cost-brisbane/',false),
(50,'Leaking tap',1,8600,18500,28000,'Per job','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'Blocked drain',2,16000,34500,54000,'Standard clear','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'Toilet repair',3,16000,27000,38000,'Per job','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'New toilet',4,43000,65000,97000,'Supplied and fitted','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'Hot water, electric',5,86500,195000,325000,'Installed','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'Hot water, gas',6,130000,237500,377500,'Installed','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(50,'Hot water, heat pump',7,325000,452500,650000,'Installed','What''s The Damage, Plumber Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/plumber-cost-cairns/',false),
(51,'Gas cooktop or oven',1,16000,30000,48500,'Connect one appliance','What''s The Damage, Gas Fitting national table, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/tradies/gas-fitting/',false),
(51,'Gas bayonet or BBQ point',2,27000,43000,70000,'One new point','What''s The Damage, Gas Fitting national table, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/tradies/gas-fitting/',false),
(51,'Gas hot water connection',3,21500,38000,65000,'Gas side only','What''s The Damage, Gas Fitting national table, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/tradies/gas-fitting/',false),
(51,'Gas leak',4,21500,41000,65000,'Find and repair','What''s The Damage, Gas Fitting national table, x1.08 for Cairns (2026)','https://whatsthedamage.com.au/tradies/gas-fitting/',false),
(45,'One room',1,32500,70000,107500,'Walls and ceiling','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(45,'House interior',2,432500,700000,1025000,'3-bed house','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(45,'House exterior',3,432500,700000,1080000,'Single storey','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(45,'Queenslander exterior',4,970000,1620000,2590000,'Timber, full prep','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(45,'Fence painting',5,54000,130000,270000,'Whole fence','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(45,'Deck staining',6,54000,120000,215000,'Whole deck','What''s The Damage, Painter Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/painter-cost-cairns/',false),
(48,'Bathroom tiling',1,302500,540000,810000,'Floor and walls, supply and lay','What''s The Damage, Tiling Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/tiling-cost-cairns/',false),
(48,'Kitchen splashback',2,43000,86500,130000,'Supply and lay','What''s The Damage, Tiling Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/tiling-cost-cairns/',false),
(48,'Floor tiling',3,129000,195000,291000,'30 m², labour only','What''s The Damage, Tiling Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/tiling-cost-cairns/',false),
(48,'Outdoor tiling',4,108000,162000,240000,'20 m², labour only','What''s The Damage, Tiling Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/tiling-cost-cairns/',false),
(47,'Colorbond fence',1,258000,420000,615000,'30 m, 1.8 m high','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(47,'Timber fence',2,258000,360000,615000,'30 m paling','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(47,'Pool fence, glass',3,487500,810000,1297500,'15 m','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(47,'Pool fence, aluminium',4,165000,322500,570000,'15 m','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(47,'Gate',5,27000,54000,86500,'Single gate, installed','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(47,'Fence repair',6,32500,55000,80000,'About 5 m','What''s The Damage, Fencing Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/fencing-cost-cairns/',false),
(113,'Small deck',1,540000,810000,1080000,'15 m², hardwood','What''s The Damage, Decking Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/decking-cost-cairns/',false),
(113,'Medium deck',2,865000,1295000,1730000,'25 m², hardwood','What''s The Damage, Decking Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/decking-cost-cairns/',false),
(113,'Deck sand and oil',3,67500,107500,162500,'25 m²','What''s The Damage, Decking Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/decking-cost-cairns/',false),
(113,'Deck stairs',4,107500,215000,485000,'One flight','What''s The Damage, Decking Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/decking-cost-cairns/',false),
(113,'Pergola',5,540000,865000,1620000,'About 4 x 5 m over a deck','What''s The Damage, Decking Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/decking-cost-cairns/',false),
(109,'Driveway',1,280000,485000,650000,'40 m², plain','What''s The Damage, Concreting Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/concreting-cost-cairns/',false),
(109,'Exposed aggregate driveway',2,520000,700000,970000,'40 m²','What''s The Damage, Concreting Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/concreting-cost-cairns/',false),
(109,'Path',3,81000,120000,175000,'10 m²','What''s The Damage, Concreting Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/concreting-cost-cairns/',false),
(109,'Patio slab',4,172000,270000,390000,'20 m²','What''s The Damage, Concreting Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/concreting-cost-cairns/',false),
(109,'Shed slab',5,162500,237500,377500,'20 m²','What''s The Damage, Concreting Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/concreting-cost-cairns/',false),
(112,'Door fitted',1,27000,44000,70000,'Supply and fit one door','What''s The Damage, Carpenter Cost Cairns (verified Oct 2026) and Sunshine Coast table','https://whatsthedamage.com.au/carpenter-cost-cairns/',true),
(112,'Door repair',2,11000,19500,32000,'Rehang or repair','What''s The Damage, Carpenter Cost Cairns (verified Oct 2026) and Sunshine Coast table','https://whatsthedamage.com.au/carpenter-cost-cairns/',false),
(112,'Built-in wardrobe',3,269000,322000,485500,'One wardrobe','What''s The Damage, Carpenter Cost Cairns (verified Oct 2026) and Sunshine Coast table','https://whatsthedamage.com.au/carpenter-cost-cairns/',false),
(112,'Carpentry repairs',4,24000,37000,56000,'About 4 hours','What''s The Damage, Carpenter Cost Cairns (verified Oct 2026) and Sunshine Coast table','https://whatsthedamage.com.au/carpenter-cost-cairns/',false),
(111,'New turf',1,162000,302500,432000,'100 m², supply and lay','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(111,'Synthetic turf',2,270000,405000,648000,'50 m², supply and install','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(111,'Retaining wall',3,162000,324000,540000,'10 m², timber sleeper','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(111,'Garden beds',4,108000,216000,389000,'20 m², plants and mulch','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(111,'Irrigation',5,270000,432000,648000,'Automatic, front and back','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(111,'Backyard makeover',6,540000,1080000,1620000,'Turf, beds and simple paving','What''s The Damage, Landscaping Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/landscaping-cost/',false),
(52,'Bathroom renovation',1,1080000,1620000,2160000,'Standard bathroom, budget fittings','What''s The Damage, Bathroom Renovation Cost Cairns (verified Oct 2026)','https://whatsthedamage.com.au/bathroom-renovation-cost-cairns/',false),
(52,'Kitchen renovation',2,2700000,3780000,4860000,'Mid-range kitchen','What''s The Damage, Kitchen Renovation Calculator, Cairns row (2026)','https://whatsthedamage.com.au/kitchen-renovation-cost-calculator/',false),
(52,'Patio or carport roof',3,540000,864000,1296000,'About 20 m²','What''s The Damage, Patio Cost Australia, x1.08 (2026)','https://whatsthedamage.com.au/patio-cost/',false),
(87,'General pest treatment',1,19500,29000,48500,'Inside and out','What''s The Damage, Pest Control Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/pest-control-cost/',false),
(87,'Termite inspection',2,27000,32500,54000,'Per visit','What''s The Damage, Pest Control Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/pest-control-cost/',false),
(87,'Termite barrier',3,216000,378000,594000,'Whole house, chemical','What''s The Damage, Pest Control Cost Brisbane, x1.08 (2026)','https://whatsthedamage.com.au/pest-control-cost-brisbane/',true),
(87,'Rodents',4,21500,31500,48500,'Baits and traps','What''s The Damage, Pest Control Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/pest-control-cost/',false),
(114,'Split system, small room',1,129500,194500,270000,'2.5 kW, supplied and installed','What''s The Damage, Ducted vs Split System Cost, national x1.08 (2026)','https://whatsthedamage.com.au/ducted-vs-split-system-air-conditioning-cost/',false),
(114,'Split system, living area',2,194500,270000,378000,'5 kW, supplied and installed','What''s The Damage, Air Conditioning Cost Australia, national x1.08 (Oct 2026)','https://whatsthedamage.com.au/air-conditioner-rebate/',false),
(114,'Split system, large area',3,237500,345500,486000,'7 kW, supplied and installed','What''s The Damage, Air Conditioning Cost Australia, national x1.08 (Oct 2026)','https://whatsthedamage.com.au/air-conditioner-rebate/',true),
(114,'Ducted system',4,864000,1188000,1512000,'Basic whole home','What''s The Damage, Air Conditioning Cost Australia, national x1.08 (Oct 2026)','https://whatsthedamage.com.au/air-conditioner-rebate/',false),
(114,'Aircon service',5,11000,19500,34500,'One unit','What''s The Damage, True Cost of Owning a Home, x1.08 (2026)','https://whatsthedamage.com.au/homeowner-hub/true-cost-of-owning-a-home-australia/',true),
(115,'Washing machine repair',1,25000,35000,50000,'Call-out and repair','The Quote Yard, Appliance Repairs QLD 2026','https://www.thequoteyard.com.au/services/appliance-repairs-qld',true),
(115,'Fridge or freezer repair',2,25000,45000,70000,'Call-out and repair','The Quote Yard, Appliance Repairs NSW 2026 (QLD page lists call-out only)','https://www.thequoteyard.com.au/services/appliance-repairs-nsw',true),
(115,'Oven or cooktop repair',3,18000,30000,45000,'Call-out and repair','The Quote Yard, Appliance Repairs NSW 2026 (QLD page lists call-out only)','https://www.thequoteyard.com.au/services/appliance-repairs-nsw',true),
(116,'Locked out',1,13000,19500,32500,'Business hours','What''s The Damage, Locksmith Cost Townsville (nearest city table, Nov 2026)','https://whatsthedamage.com.au/locksmith-cost-townsville/',false),
(116,'New lock fitted',2,13000,24000,38000,'One basic lock','What''s The Damage, Locksmith Cost Townsville (nearest city table, Nov 2026)','https://whatsthedamage.com.au/locksmith-cost-townsville/',false),
(116,'Rekey the house',3,19600,34000,52000,'4 locks','What''s The Damage, Locksmith Cost Townsville (nearest city table, Nov 2026)','https://whatsthedamage.com.au/locksmith-cost-townsville/',true),
(18,'House wash',1,27000,45500,75500,'Single storey, outside','What''s The Damage, Pressure Washing Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/pressure-washing/',false),
(18,'Driveway clean',2,16000,27000,43000,'Standard driveway','What''s The Damage, Pressure Washing Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/pressure-washing/',true),
(18,'Mould treatment and wash',3,32500,59500,97000,'Whole outside','What''s The Damage, Pressure Washing Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/pressure-washing/',false),
(5,'Small home windows',1,11000,16000,26000,'Up to 10 windows, inside and out','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(5,'Medium home windows',2,16000,29000,48500,'10 to 20 windows, inside and out','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(5,'Large home windows',3,24000,41000,70000,'20+ windows, inside and out','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(97,'Small home, outside',1,11000,16000,26000,'Up to 10 windows','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(97,'Medium home, outside',2,16000,29000,48500,'10 to 20 windows','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(97,'Two storey or hard to reach',3,21500,38000,59500,'Whole home','What''s The Damage, Window Cleaning Cost Australia, national x1.08 (2026)','https://whatsthedamage.com.au/tradies/window-cleaning/',false),
(2,'Bond clean, 2 bedroom',1,27000,43000,54000,'Whole home','What''s The Damage, House Cleaning Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/house-cleaning-cost-cairns/',false),
(2,'Bond clean, 3 bedroom',2,38000,52000,75500,'Whole home','What''s The Damage, House Cleaning Cost Cairns (verified Nov 2026)','https://whatsthedamage.com.au/house-cleaning-cost-cairns/',false),
(6,'Carpets, whole home',1,16000,27000,38000,'3-bed home','What''s The Damage, Carpet Cleaning Cost Australia, national x1.08 (Nov 2026)','https://whatsthedamage.com.au/carpet-cleaning-cost/',true),
(6,'End of lease carpets',2,15000,22500,43000,'Whole home','What''s The Damage, Carpet Cleaning Cost Australia, national x1.08 (Nov 2026)','https://whatsthedamage.com.au/carpet-cleaning-cost/',false),
(117,'Basic service',1,15000,24500,35000,'At your place','Yellow Pages, How much does a car service cost? (2026)','https://www.yellowpages.com.au/articles/mechanics-and-motor-engineers/car-service-cost-service-your-car',true),
(117,'Logbook service',2,25000,38500,55000,'At your place','Yellow Pages, How much does a car service cost? (2026)','https://www.yellowpages.com.au/articles/mechanics-and-motor-engineers/car-service-cost-service-your-car',false),
(117,'Fault diagnosis or repair',3,12000,18000,25000,'Small job','Airtasker, mechanic costs (Apr-Jun 2026 bookings)','https://www.airtasker.com/mechanic',false),
(158,'BAS, one quarter',1,15000,30000,50000,'Prepare and lodge','Trinity Group, Accountant cost for small business 2026','https://trinitygroup.com.au/post/accountant-cost-small-business-2026/',true),
(159,'Individual tax return',1,10000,17500,25000,'One employer','What''s The Damage, Tax Accountant Cost Australia (Sep 2026)','https://whatsthedamage.com.au/tax-accountant-cost/',true),
(159,'Sole trader tax return',2,15000,30000,50000,'Per return','What''s The Damage, Tax Accountant Cost Australia (Sep 2026)','https://whatsthedamage.com.au/tax-accountant-cost/',true),
(180,'Party catering',1,75000,114000,135000,'30 guests','Bark, Caterers price per head (nationwide)','https://www.bark.com/en/au/caterers/',false),
(78,'Pool safety certificate',1,25000,32200,40000,'Inspection and certificate','Cassowary Coast Regional Council, pool safety certificate fee 2026/27 ($275 + $47.30 certificate)','https://www.cassowarycoast.qld.gov.au/files/assets/public/v/2/plan-and-build/documents/building-planning-and-plumbing-forms-and-factsheets/application-for-pool-safety-certificate.pdf',true)
on conflict (skill_id, name) do nothing;

-- Lead bills and extra suburbs (waiting on approval when written)
alter table public.trade_orders drop constraint trade_orders_kind_check;
alter table public.trade_orders add constraint trade_orders_kind_check check (kind in ('plan','win','offer','lead'));
create or replace function public.save_extra_areas(p_suburbs int[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce(array_length(p_suburbs, 1), 0) > 300 then raise exception 'That''s too many suburbs'; end if;
  delete from worker_extra_suburbs w where w.worker_id = auth.uid() and not (w.suburb_id = any(coalesce(p_suburbs, '{}')));
  insert into worker_extra_suburbs (worker_id, suburb_id)
    select auth.uid(), s.id from suburbs s where s.id = any(coalesce(p_suburbs, '{}'))
    on conflict do nothing;
end $$;
revoke all on function public.save_extra_areas(int[]) from public, anon;
grant execute on function public.save_extra_areas(int[]) to authenticated;
