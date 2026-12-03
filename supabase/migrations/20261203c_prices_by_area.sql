-- Prices by area. A customer only sees a price range when we have a real, sourced price for that job in their area.
-- No price for the area, or a price we estimated, means no number: tradies price it.

create table if not exists public.skill_type_prices(
  skill_type_id int not null references public.skill_types(id),
  area_id int not null references public.areas(id),
  lo_cents int not null, mid_cents int not null, hi_cents int not null,
  note text, source text, url text,
  known boolean not null default false, -- true only when sourced for this area with all three figures real
  checked_on date, uplifted_on date, updated_at timestamptz not null default now(),
  primary key (skill_type_id, area_id),
  check (lo_cents >= 0 and lo_cents <= mid_cents and mid_cents <= hi_cents)
);
alter table public.skill_type_prices enable row level security;
create index if not exists skill_type_prices_area on public.skill_type_prices(area_id);

-- Move the researched figures across, all researched for Cairns (area 1). Only the ones sourced for Cairns with a real typical price are known.
insert into public.skill_type_prices(skill_type_id, area_id, lo_cents, mid_cents, hi_cents, note, source, url, known, checked_on, uplifted_on)
select t.id, 1, t.price_lo_cents, t.price_mid_cents, t.price_hi_cents, t.price_note, t.price_source, t.price_url,
  (t.price_source ilike '%cairns%' and t.price_source not ilike '%x1.08%' and t.price_source not ilike '%national%' and not coalesce(t.mid_estimated, false)),
  t.price_checked_on, t.price_uplifted_on
from public.skill_types t where t.price_lo_cents is not null and t.price_mid_cents is not null and t.price_hi_cents is not null
on conflict do nothing;
comment on column public.skill_types.price_lo_cents is 'Old, not read. Prices live in skill_type_prices, by area.';

-- What a customer in an area sees: known prices only.
create or replace function public.type_prices(p_area int) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.skill_type_id, 'lo', p.lo_cents, 'mid', p.mid_cents, 'hi', p.hi_cents, 'note', p.note)), '[]'::jsonb)
  from skill_type_prices p join skill_types t on t.id = p.skill_type_id
  where p.area_id = p_area and p.known and t.active
$$;
grant execute on function public.type_prices(int) to anon, authenticated;

-- The customer's price range for a job: the known price of the type they picked, in the job's area, cut to the level they chose. Null when unknown.
create or replace function public.job_band(j jobs) returns int[] language sql stable security definer set search_path to 'public' as $$
  select case coalesce(j.priority, 'good')
    when 'good' then array[p.lo_cents, p.mid_cents]
    when 'better' then array[p.mid_cents, (p.mid_cents + p.hi_cents) / 2]
    else array[(p.mid_cents + p.hi_cents) / 2, p.hi_cents] end
  from skill_type_prices p
  where p.skill_type_id = any(coalesce(j.skill_type_ids, '{}')) and p.known
    and p.area_id = (select s.area_id from suburbs s where s.id = j.suburb_id)
  order by p.hi_cents desc limit 1
$$;

-- Admin: the guide for one area, every active and inactive type, with its price there if any.
create or replace function public.admin_price_guide(p_area int) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'skill_id', t.skill_id, 'name', t.name, 'sort', t.sort, 'active', t.active,
      'lo', p.lo_cents, 'mid', p.mid_cents, 'hi', p.hi_cents, 'note', p.note, 'source', p.source, 'url', p.url, 'known', coalesce(p.known, false),
      'checked_on', p.checked_on, 'uplifted_on', p.uplifted_on) order by t.skill_id, t.sort)
    from skill_types t left join skill_type_prices p on p.skill_type_id = t.id and p.area_id = p_area), '[]'::jsonb);
end $$;

-- Admin: save a type's name and on/off, and its price in one area. Known is the admin's call: only tick it for a real local price.
create or replace function public.admin_type_price_save(p_id int, p_area int, p_name text, p_active boolean,
  p_lo int, p_mid int, p_hi int, p_note text, p_source text, p_url text, p_known boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update skill_types set name = coalesce(nullif(trim(p_name), ''), name), active = coalesce(p_active, active) where id = p_id;
  if not found then raise exception 'That job type is gone'; end if;
  if p_lo is null and p_mid is null and p_hi is null then
    update skill_type_prices set known = false, updated_at = now() where skill_type_id = p_id and area_id = p_area;
    return;
  end if;
  if p_lo is null or p_mid is null or p_hi is null or p_lo < 0 or p_lo > p_mid or p_mid > p_hi then raise exception 'Low, typical and high must go up in order'; end if;
  if coalesce(p_known, false) and length(trim(coalesce(p_source, ''))) < 3 then raise exception 'Add where the price comes from'; end if;
  insert into skill_type_prices(skill_type_id, area_id, lo_cents, mid_cents, hi_cents, note, source, url, known, checked_on, updated_at)
  values (p_id, p_area, p_lo, p_mid, p_hi, nullif(trim(coalesce(p_note, '')), ''), nullif(trim(coalesce(p_source, '')), ''), nullif(trim(coalesce(p_url, '')), ''),
          coalesce(p_known, false), public.bne_today(), now())
  on conflict (skill_type_id, area_id) do update set lo_cents = excluded.lo_cents, mid_cents = excluded.mid_cents, hi_cents = excluded.hi_cents,
    note = excluded.note, source = excluded.source, url = excluded.url, known = excluded.known, checked_on = excluded.checked_on, uplifted_on = null, updated_at = now();
end $$;

-- Admin: a new job type under a trade. Its price is added per area.
create or replace function public.admin_type_add(p_skill int, p_name text) returns int
language plpgsql security definer set search_path to 'public' as $$
declare v int;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Add a name'; end if;
  insert into skill_types(skill_id, name, sort) values (p_skill, trim(p_name), coalesce((select max(sort) + 1 from skill_types where skill_id = p_skill), 1)) returning id into v;
  return v;
end $$;
grant execute on function public.admin_price_guide(int), public.admin_type_price_save(int, int, text, boolean, int, int, int, text, text, text, boolean), public.admin_type_add(int, text) to authenticated;

-- Every 1 July: inflation on prices not re-checked in the last 6 months.
create or replace function public.price_guide_uplift() returns void language plpgsql security definer set search_path to 'public' as $$
declare f numeric := 1 + public.setting_num('price_inflation_pct', 4) / 100.0;
begin
  update skill_type_prices set lo_cents = (round(lo_cents * f / 500.0) * 500)::int, mid_cents = (round(mid_cents * f / 500.0) * 500)::int,
    hi_cents = (round(hi_cents * f / 500.0) * 500)::int, uplifted_on = public.bne_today(), updated_at = now()
  where checked_on is null or checked_on < public.bne_today() - 180;
end $$;

-- Lead price goes by how big the job type is. Never shown to customers, so it uses our figures for the type even where the customer sees no range:
-- the job's own area first, then the type's figures anywhere. No type picked: the smallest lead.
create or replace function public.job_lead_cents(j jobs) returns int language sql stable security definer set search_path to 'public' as $$
  select public.lead_price_cents(coalesce((public.job_band(j))[2],
    (select p.mid_cents from skill_type_prices p where p.skill_type_id = any(coalesce(j.skill_type_ids, '{}'))
     order by (p.area_id = (select s.area_id from suburbs s where s.id = j.suburb_id)) desc, p.mid_cents desc limit 1)))
$$;
