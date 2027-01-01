-- "No one available" check matches on type of work and area only (31 Dec, Grant). Licence, bank details, ID and the
-- rest never count: someone who does this work nearby is someone who could do it.
create or replace function public.job_could_be_done(j jobs)
 returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from workers w
    where w.approved and not w.suspended and w.id <> j.customer_id and not public.is_admin_id(w.id)
      and public.is_test(w.id) = public.is_test(j.customer_id)
      and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                  where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
      and (public.km_between(w.base_suburb_id, j.suburb_id) <= w.radius_km
           or exists (select 1 from worker_extra_suburbs x where x.worker_id = w.id and x.suburb_id = j.suburb_id)))
$function$;
