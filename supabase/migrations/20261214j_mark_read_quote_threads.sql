-- Reading a quote conversation counts as read for the tradie too (only the booked worker could mark a chat read,
-- so a tradie's unread count never cleared and stayed on after they were booked).
create or replace function public.mark_read(p_job uuid)
 returns void language sql security definer set search_path to 'public' as $function$
  insert into message_reads(job_id, user_id, last_read_at)
  select p_job, auth.uid(), now() from jobs j where j.id = p_job
    and (j.customer_id = auth.uid() or j.worker_id = auth.uid()
         or exists (select 1 from messages m where m.job_id = p_job and m.thread_worker = auth.uid()))
  on conflict (job_id, user_id) do update set last_read_at = now()
$function$;
