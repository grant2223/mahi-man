-- The console said "Finding someone" on jobs whose reply window had closed with no replies. The list now says
-- whether replies have closed, so it can say "No replies yet" and point to Raise budget or Repost.
CREATE OR REPLACE FUNCTION public.business_jobs()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      'closed', j.status = 'searching' and j.closes_at is not null and j.closes_at <= now(),
      'fee_saved_cents', case when j.trade or coalesce(j.price_cents, 0) <= 0 then 0 else
        least(greatest(round(j.price_cents * (r->>'pct')::numeric / 100)::int, coalesce((r->>'min')::int, 0)), coalesce((r->>'max')::int, 2147483647)) end)
      order by j.created_at desc)
    from jobs j left join job_types t on t.id = j.job_type_id left join suburbs s on s.id = j.suburb_id
    left join workers w on w.id = j.worker_id left join profiles wp on wp.id = j.worker_id
    where j.created_at > now() - interval '90 days'
      and (j.customer_id = me or (b.owner_id = me and (j.customer_id = b.owner_id or j.customer_id in (select profile_id from business_members where account_id = b.id and profile_id is not null))))), '[]'::jsonb);
end $function$;
