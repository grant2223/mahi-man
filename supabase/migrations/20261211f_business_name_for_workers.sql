-- A job a business posts shows the business to workers ("Test Cafe"), not the staff member's first name.
-- available_jobs_v2 gains business_name; job_business_name(p_job) gives it to the booked worker on the job screen.

create or replace function public.available_jobs_v2()
 returns setof jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select to_jsonb(a) || jsonb_build_object('priority', j.priority, 'women_only', j.women_only, 'size', j.size, 'access', j.access,
    'quotes_in', public.replies_in(j.id), 'quote_cap', j.quote_cap, 'closes_at', j.closes_at,
    'can_reply', j.quote_cap is null or ((j.closes_at is null or j.closes_at > now()) and public.replies_in(j.id) < j.quote_cap),
    'cant_reason', case when j.quote_cap is null then null when j.closes_at is not null and j.closes_at <= now() then 'Replies have closed'
                        when public.replies_in(j.id) >= j.quote_cap then 'Full' end,
    'customer_card', (select card_last4 is not null from profiles where id = j.customer_id),
    'customer_paid_jobs', (select count(*) from jobs x where x.customer_id = j.customer_id and x.status = 'confirmed'),
    'customer_cancel_pct', (select case when count(*) >= 3 then round(100.0 * count(*) filter (where x.status = 'cancelled' and x.cancelled_by is distinct from 'system') / count(*)) end
                            from jobs x where x.customer_id = j.customer_id and x.status <> 'awaiting_payment'),
    'band', to_jsonb(public.job_band(j)),
    'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
    'lead_cents', case when j.trade and coalesce((select value from settings where key = 'leads_on'), 'off') = 'on'
                       and not exists (select 1 from lead_charges c where c.job_id = j.id and c.worker_id = auth.uid()) then public.job_lead_cents(j) end,
    'business_name', (select nullif(trim(b.name), '') from public.business_account_of(j.customer_id) b where b.id is not null))
  from public.available_jobs() a join jobs j on j.id = a.id
$function$;

create or replace function public.job_business_name(p_job uuid)
 returns text
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select nullif(trim(b.name), '')
  from jobs j, public.business_account_of(j.customer_id) b
  where j.id = p_job and b.id is not null
    and (j.worker_id = auth.uid() or j.customer_id = auth.uid() or public.is_admin())
$function$;

grant execute on function public.job_business_name(uuid) to authenticated;
