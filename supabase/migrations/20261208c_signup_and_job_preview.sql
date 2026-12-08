-- The two functions the sign-up and Do work rebuild calls that never reached the database (found in the 8 Dec real-world test).

-- Sign-up, the short version: first and last name, and for workers where they're based. Nothing else is asked here.
create or replace function public.save_basics(p_first text, p_last text, p_suburb integer default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(p_first, ''))) = 0 then raise exception 'Add your first name'; end if;
  if length(trim(coalesce(p_last, ''))) = 0 then raise exception 'Add your last name'; end if;
  if p_suburb is not null and not exists (select 1 from suburbs where id = p_suburb) then raise exception 'Select your suburb'; end if;
  update profiles set first_name = left(trim(p_first), 60), last_name = left(trim(p_last), 60),
    home_suburb_id = coalesce(p_suburb, home_suburb_id),
    area_id = case when p_suburb is not null and (home_suburb_id is distinct from p_suburb or area_id is null)
                   then (select area_id from suburbs where id = p_suburb) else area_id end
  where id = auth.uid();
end $$;

-- One open job, for anyone signed in, before they've finished setting up as a worker: what Do work shows when they tap it.
-- It only shows the job. Saying they're available still goes through offer_job and every check there.
create or replace function public.job_preview(p_job uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', j.id, 'job_name', coalesce(j.title, jt.name), 'category', c.name, 'icon', coalesce(c.icon, 'other'), 'suburb', s.name,
    'distance_km', round(km_between(w.base_suburb_id, j.suburb_id)::numeric, 1), 'earn_cents', j.price_cents, 'max_hours', jt.max_hours,
    'asap', j.asap, 'start_at', j.start_at, 'details', j.details,
    'included', case when cardinality(j.included) > 0 then j.included else jt.included end,
    'excluded', case when cardinality(j.included) > 0 then j.excluded else jt.excluded end,
    'cover_path', (select path from job_media m where m.job_id = j.id and m.kind = 'photo' order by sort limit 1),
    'photo_count', (select count(*)::int from job_media m where m.job_id = j.id and m.kind = 'photo'),
    'video_path', (select path from job_media m where m.job_id = j.id and m.kind = 'video' limit 1),
    'customer_id', p.id,
    'customer_name', split_part(p.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(p.full_name, ' ', 2), ''), 1) || '.', ''),
    'customer_photo', p.photo_path, 'customer_verified', p.id_status = 'verified', 'customer_rating', public.rating_of(p.id),
    'customer_jobs', (select count(*) from jobs x where x.customer_id = p.id and x.status not in ('cancelled', 'awaiting_payment')),
    'customer_since', p.created_at, 'searching_at', j.searching_at,
    'others_keen', (select count(*) from job_offers o where o.job_id = j.id and o.status = 'pending' and o.expires_at > now()),
    'invited_me', coalesce(auth.uid() = any(j.invited), false), 'customer_scores', public.scores_of(p.id),
    'trade', j.trade, 'budget_min_cents', j.budget_min_cents, 'budget_max_cents', j.budget_max_cents,
    'urgent', false, 'pay_method', j.pay_method, 'price_unit', j.price_unit, 'unit_price_cents', j.unit_price_cents, 'unit_qty', j.unit_qty,
    'priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access,
    'quotes_in', public.replies_in(j.id), 'quote_cap', j.quote_cap, 'closes_at', j.closes_at,
    'can_reply', j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap),
    'cant_reason', case when j.quote_cap is null then null when j.closes_at is not null and j.closes_at <= now() then 'Replies have closed'
                        when public.replies_in(j.id) >= j.quote_cap then 'Full' end,
    'band', to_jsonb(public.job_band(j)),
    'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb))
  from jobs j
  join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id
  join suburbs s on s.id = j.suburb_id
  join profiles p on p.id = j.customer_id
  left join workers w on w.id = auth.uid()
  where j.id = p_job and j.status = 'searching' and auth.uid() is not null
    and j.customer_id <> auth.uid() and not public.blocked_between(auth.uid(), j.customer_id)
$$;

revoke all on function public.save_basics(text, text, integer), public.job_preview(uuid) from public, anon;
grant execute on function public.save_basics(text, text, integer), public.job_preview(uuid) to authenticated;
