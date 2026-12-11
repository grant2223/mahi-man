-- Offers show only in their own area (Grant, 11 Dec): in Cairns you see Cairns offers, in Sydney Sydney offers.
-- The area is where the person is right now (the app sends it from their location), else their saved area.
create or replace function public.partner_offers(p_side text, p_area integer default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare r jsonb; v_area int;
begin
  if not public.is_plus(auth.uid()) then return '[]'::jsonb; end if;
  v_area := coalesce(p_area, (select area_id from profiles where id = auth.uid()));
  if v_area is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x.j order by (x.j->>'featured')::boolean desc, (x.j->>'km')::numeric asc nulls last, x.live_at), '[]'::jsonb) into r
  from (select public.partner_json(p) j, p.live_at from partners p join suburbs s on s.id = p.suburb_id
        where public.partner_showing(p) and s.area_id = v_area) x;
  if auth.uid() is not null then
    insert into partner_events(partner_id, user_id, kind)
    select (x->>'id')::bigint, auth.uid(), 'view' from jsonb_array_elements(r) x on conflict do nothing;
  end if;
  return r;
end $function$;
