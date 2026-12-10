-- The business name of the tradie on a trade job, for that job's customer (and the tradie and admins).
-- The quote showed "Test Plumbing" but the tracking screen showed the person, "Tama T.", because
-- person_card has no business name and customers can't read the workers table.
create or replace function public.trade_business_name(p_job uuid)
 returns text
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select nullif(trim(w.business_name), '')
  from jobs j join workers w on w.id = j.worker_id
  where j.id = p_job and j.trade
    and (j.customer_id = auth.uid() or j.worker_id = auth.uid() or public.is_admin())
$function$;
revoke all on function public.trade_business_name(uuid) from public, anon;
grant execute on function public.trade_business_name(uuid) to authenticated;
