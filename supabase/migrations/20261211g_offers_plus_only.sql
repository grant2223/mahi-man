-- Local offers for customers are a Plus benefit: a thank-you from local businesses to the people who use Mahi Man.
-- Worker offers stay open to workers.
create or replace function public.partner_offers(p_side text, p_area integer default null::integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare r jsonb; v_area integer;
begin
  if p_side <> 'work' and not public.is_plus(auth.uid()) then return '[]'::jsonb; end if;
  v_area := coalesce(p_area, (select area_id from profiles where id = auth.uid()));
  if v_area is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(public.partner_json(p) order by (p.plan = 'featured') desc, p.live_at), '[]'::jsonb) into r
  from partners p join suburbs s on s.id = p.suburb_id
  where public.partner_showing(p) and s.area_id = v_area
    and (p.audience = 'both' or p.audience = case when p_side = 'work' then 'workers' else 'customers' end);
  if auth.uid() is not null then
    insert into partner_events(partner_id, user_id, kind)
    select (x->>'id')::bigint, auth.uid(), 'view' from jsonb_array_elements(r) x on conflict do nothing;
  end if;
  return r;
end $function$;

create or replace function public.partner_offer(p_id bigint)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare p partners; v_worker boolean;
begin
  select * into p from partners where id = p_id;
  if not found or not public.partner_showing(p) then raise exception 'This offer has ended'; end if;
  select coalesce(is_worker, false) into v_worker from profiles where id = auth.uid();
  if not public.is_plus(auth.uid()) and not (coalesce(v_worker, false) and p.audience in ('workers', 'both')) then
    raise exception 'Local offers come with Plus';
  end if;
  if auth.uid() is not null then insert into partner_events(partner_id, user_id, kind) values (p_id, auth.uid(), 'tap') on conflict do nothing; end if;
  return public.partner_json(p) || jsonb_build_object('code', p.offer_code);
end $function$;

create or replace function public.partner_after_job(p_job uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs; v_cat int; p partners; side text;
begin
  select * into j from jobs where id = p_job and auth.uid() in (customer_id, worker_id);
  if not found then return null; end if;
  side := case when auth.uid() = j.customer_id then 'customers' else 'workers' end;
  if side = 'customers' and not public.is_plus(auth.uid()) then return null; end if;
  select category_id into v_cat from job_types where id = j.job_type_id;
  select * into p from partners x where public.partner_showing(x) and (x.audience = 'both' or x.audience = side) and v_cat = any(x.category_ids)
  order by (x.plan = 'featured') desc, random() limit 1;
  if not found then return null; end if;
  insert into partner_events(partner_id, user_id, kind) values (p.id, auth.uid(), 'view') on conflict do nothing;
  return public.partner_json(p);
end $function$;
