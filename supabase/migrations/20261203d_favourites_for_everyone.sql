-- Saving favourite workers is for every customer, not part of Plus. Plus is only about the in-person service (no booking fees, Top quality tradies).
create or replace function public.save_worker(p_worker uuid, p_heart boolean default false)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_worker = auth.uid() then raise exception 'That''s your own code'; end if;
  if not exists (select 1 from workers w join profiles p on p.id = w.id where w.id = p_worker and not p.suspended) then
    raise exception 'That worker isn''t on Mahi Man right now';
  end if;
  if public.blocked_between(auth.uid(), p_worker) then raise exception 'That worker isn''t on Mahi Man right now'; end if;
  insert into saved_workers(customer_id, worker_id, hearted) values (auth.uid(), p_worker, p_heart)
    on conflict (customer_id, worker_id) do update set hearted = saved_workers.hearted or excluded.hearted;
end $function$;
