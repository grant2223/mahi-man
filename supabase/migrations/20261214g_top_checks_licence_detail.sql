-- Best quality jobs, Licence check: when no current licence is on file it always said "Not needed for this trade",
-- even for a plumber whose trade needs one (and the console's setup said "Add your plumbing licence").
-- Now it says what's true: being checked, needed for your trade, or not needed.
do $$
declare d text;
begin
  select pg_get_functiondef('public.top_checks_of(uuid)'::regprocedure) into d;
  d := replace(d,
    $a$'detail', coalesce((select d || ', current' from lic), 'Not needed for this trade')),$a$,
    $b$'detail', coalesce((select d || ', current' from lic),
        case when exists (select 1 from worker_credentials c join credential_types ct on ct.id = c.credential_type_id
                          where c.worker_id = p_worker and ct.trade and c.status = 'pending') then 'Sent, being checked'
             when (select v from needs_lic) then 'Needed for your trade'
             else 'Not needed for this trade' end)),$b$);
  if strpos(d, 'Needed for your trade') = 0 then raise exception 'top_checks_of: licence detail not found'; end if;
  execute d;
end $$;
