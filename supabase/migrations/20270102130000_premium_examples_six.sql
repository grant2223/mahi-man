-- Premium page: six $1,000+ jobs (at most two per trade), the tradie's own trades first.
create or replace function public.premium_examples() returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select w.id, coalesce((select s.area_id from suburbs s where s.id = w.base_suburb_id), 1) area from workers w where w.id = auth.uid()),
  pool as (
    select t.name, s.name skill, p.lo_cents lo, p.hi_cents hi, p.mid_cents mid,
           exists (select 1 from worker_skills ws where ws.worker_id = auth.uid() and ws.skill_id = s.id) own
    from skill_type_prices p join skill_types t on t.id = p.skill_type_id join skills s on s.id = t.skill_id
    where p.known and p.area_id = coalesce((select area from me), 1) and p.mid_cents > public.setting_int('premium_only_over_cents', 99999)
      and p.mid_cents < 2000000),
  ranked as (select *, row_number() over (partition by skill order by mid desc) rn from pool),
  pick as (select distinct on (name) * from ranked where rn <= 2 order by name, own desc, mid desc)
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'skill', skill, 'lo', lo, 'hi', hi) order by own desc, rn, mid desc), '[]'::jsonb)
  from (select * from pick order by own desc, rn, mid desc limit 6) z
$$;
