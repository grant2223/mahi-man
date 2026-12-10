-- Admin > Best quality: the review shows whether the tradie is on Premium (Best quality is for Premium tradies).
-- Adds one column, premium, at the end, so the function is dropped and made again with the same body.
drop function if exists public.admin_top_apps();
create function public.admin_top_apps()
 returns table(worker_id uuid, full_name text, photo_path text, business text, trade text, created_at timestamp with time zone, abn text, abn_since text, licence text, licence_no text, insurance_to text, insurance_path text, google_link text, google_rating numeric, google_reviews integer, refs jsonb, photos text[], mm_jobs bigint, premium boolean)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select w.id, p.full_name, p.photo_path, w.business_name,
    (select string_agg(k.name, ', ' order by k.name) from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade),
    w.top_applied_at, w.abn, 'check on ABN Lookup',
    (select ct.short from worker_credentials c join credential_types ct on ct.id = c.credential_type_id where c.worker_id = w.id and ct.trade and c.status = 'verified' order by c.decided_at desc nulls last limit 1),
    (select c.number from worker_credentials c join credential_types ct on ct.id = c.credential_type_id where c.worker_id = w.id and ct.trade and c.status = 'verified' order by c.decided_at desc nulls last limit 1),
    to_char(w.insurance_expiry, 'FMDD Mon YYYY'), w.insurance_path, w.google_link, w.google_rating, w.google_reviews, w.top_refs,
    public.work_photo_paths(w.id),
    (select count(*) from jobs j where j.worker_id = w.id and j.status in ('finished','confirmed')),
    public.is_premium(w.id)
  from workers w join profiles p on p.id = w.id
  where public.staff_can('checks') and w.top_status = 'applied' order by w.top_applied_at
$function$;
grant execute on function public.admin_top_apps() to authenticated;
