-- Messages stay open for an hour after a job is confirmed done (Grant, 2 Jan 2027),
-- in case something comes up and either side needs to message again. Then they close.
drop policy if exists "send message" on public.messages;
create policy "send message" on public.messages for insert with check (
  sender_id = auth.uid()
  and not (select p.suspended from public.profiles p where p.id = auth.uid())
  and (
    exists (
      select 1 from public.jobs j
      where j.id = messages.job_id
        and j.worker_id is not null
        and (
          j.status = any (array['accepted','in_progress','finished','disputed']::job_status[])
          or (j.status = 'confirmed'::job_status and coalesce(j.confirmed_at, j.finished_at, now()) > now() - interval '1 hour')
        )
        and (j.customer_id = auth.uid() or j.worker_id = auth.uid())
        and coalesce(messages.thread_worker, j.worker_id) = j.worker_id
        and not public.blocked_between(j.customer_id, j.worker_id)
    )
    or (thread_worker is not null and public.quote_open(job_id, thread_worker))
  )
);
