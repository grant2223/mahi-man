-- You got the lead and the lead page show the customer's face, not just initials (28 Dec).
CREATE OR REPLACE FUNCTION public.lead_contact(p_job uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object('job', j.id, 'name', p.full_name, 'first', public.first_name(p.id), 'phone', coalesce(pc.phone, p.phone), 'email', public.email_of(p.id),
    'address', j.address, 'suburb', s.name, 'postcode', s.postcode, 'got_at', c.created_at, 'cents', c.amount_cents, 'photo', p.photo_path)
  from lead_charges c join jobs j on j.id = c.job_id join profiles p on p.id = j.customer_id
  left join profile_contact pc on pc.id = p.id
  left join suburbs s on s.id = j.suburb_id
  where c.job_id = p_job and c.worker_id = auth.uid()
$function$;
