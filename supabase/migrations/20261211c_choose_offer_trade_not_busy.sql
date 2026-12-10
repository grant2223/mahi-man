-- Selecting a tradie's quote failed with "They have just taken another job" whenever that tradie already had a booked job.
-- Tradies book jobs ahead and hold many (this function already leaves their other trade quotes open), so the
-- one-job-at-a-time check is for helping-hand jobs only.
CREATE OR REPLACE FUNCTION public.choose_offer(p_job uuid, p_worker uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs; o job_offers;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found or j.status <> 'searching' then raise exception 'This job already has someone'; end if;
  if j.fee_status = 'due' then raise exception 'Pay the booking fee first'; end if;
  select * into o from job_offers where job_id = p_job and worker_id = p_worker for update;
  if not found or o.status <> 'pending' or o.expires_at <= now() then raise exception 'That offer has run out. Pick someone else.'; end if;
  if not j.trade and exists (select 1 from jobs where worker_id = p_worker and status in ('accepted','in_progress') and not trade) then
    raise exception 'They have just taken another job. Pick someone else.';
  end if;
  update jobs set worker_id = p_worker, status = 'accepted', accepted_at = now(),
    price_cents = case when j.trade then o.price_cents else price_cents end,
    start_at = case when j.trade then o.can_come_at else start_at end,
    asap = case when j.trade then false else asap end,
    included = case when j.trade and coalesce(o.included, '') <> '' then coalesce(included, '{}') || o.included else included end,
    eta_at = case when j.trade then o.can_come_at when j.asap then now() + make_interval(mins => o.eta_minutes) else j.start_at end
  where id = p_job;
  insert into job_secrets(job_id, start_code) values (p_job, lpad((floor(random()*10000))::int::text, 4, '0'))
  on conflict (job_id) do update set start_code = excluded.start_code;
  update job_offers set status = case when worker_id = p_worker then 'chosen' else 'lost' end where job_id = p_job and status = 'pending';
  update job_offers set status = 'withdrawn' where worker_id = p_worker and job_id <> p_job and status = 'pending'
    and not exists (select 1 from jobs x where x.id = job_offers.job_id and x.trade);
end $function$;
