-- Local offers are one Plus benefit (Grant, 11 Dec): anyone on Plus, customer or worker, sees every live offer
-- in every area, nearest first. No Plus, no offers. "Who it's for" no longer splits offers.
create or replace function public.partner_offers(p_side text, p_area integer default null::integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare r jsonb;
begin
  if not public.is_plus(auth.uid()) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x.j order by (x.j->>'featured')::boolean desc, (x.j->>'km')::numeric asc nulls last, x.live_at), '[]'::jsonb) into r
  from (select public.partner_json(p) j, p.live_at from partners p where public.partner_showing(p)) x;
  if auth.uid() is not null then
    insert into partner_events(partner_id, user_id, kind)
    select (x->>'id')::bigint, auth.uid(), 'view' from jsonb_array_elements(r) x on conflict do nothing;
  end if;
  return r;
end $function$;

create or replace function public.partner_offer(p_id bigint)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare p partners;
begin
  select * into p from partners where id = p_id;
  if not found or not public.partner_showing(p) then raise exception 'This offer has ended'; end if;
  if not public.is_plus(auth.uid()) then raise exception 'Local offers come with Plus'; end if;
  if auth.uid() is not null then insert into partner_events(partner_id, user_id, kind) values (p_id, auth.uid(), 'tap') on conflict do nothing; end if;
  return public.partner_json(p) || jsonb_build_object('code', p.offer_code);
end $function$;

-- After a matching job: one offer from the job's own area, for Plus members on either side of the job.
create or replace function public.partner_after_job(p_job uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs; v_cat int; v_area int; p partners;
begin
  select * into j from jobs where id = p_job and auth.uid() in (customer_id, worker_id);
  if not found or not public.is_plus(auth.uid()) then return null; end if;
  select category_id into v_cat from job_types where id = j.job_type_id;
  select area_id into v_area from suburbs where id = j.suburb_id;
  select x.* into p from partners x join suburbs s on s.id = x.suburb_id
  where public.partner_showing(x) and v_cat = any(x.category_ids) and s.area_id = v_area
  order by (x.plan = 'featured') desc, random() limit 1;
  if not found then return null; end if;
  insert into partner_events(partner_id, user_id, kind) values (p.id, auth.uid(), 'view') on conflict do nothing;
  return public.partner_json(p);
end $function$;
