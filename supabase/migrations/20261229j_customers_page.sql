-- 29 Dec: Mahi Man for Business, Customers. Each customer with their face, then their jobs with the job's photo
-- (Grant: "segmented and show their profile or the job"). The list now carries the customer's id and photo, and leaves
-- out jobs the customer cancelled. The three test leads from Wiremu Parata (a test account, jobs cancelled) are removed.

create or replace function public.my_lead_jobs()
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(x order by x->>'got_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', j.id, 'title', coalesce(j.title, 'Job'), 'details', j.details, 'customer', p.full_name,
      'customer_id', p.id, 'customer_photo', p.photo_path, 'suburb', s.name, 'postcode', s.postcode,
      'got_at', c.created_at, 'cents', c.amount_cents, 'status', j.status, 'size', j.size, 'access', j.access, 'asap', j.asap, 'start_at', j.start_at,
      'band', to_jsonb(public.job_band(j)), 'priority', j.priority,
      'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(m.path order by m.sort) from job_media m where m.job_id = j.id and m.kind = 'photo'), '[]'::jsonb),
      'won', j.worker_id = c.worker_id) x
    from lead_charges c join jobs j on j.id = c.job_id join profiles p on p.id = j.customer_id left join suburbs s on s.id = j.suburb_id
    where c.worker_id = auth.uid() and (j.status <> 'cancelled' or j.worker_id = c.worker_id)
  ) y
$function$;

delete from public.lead_charges c using public.jobs j, public.profiles p
 where j.id = c.job_id and p.id = j.customer_id and p.is_test and p.full_name = 'Wiremu Parata' and j.status = 'cancelled';
