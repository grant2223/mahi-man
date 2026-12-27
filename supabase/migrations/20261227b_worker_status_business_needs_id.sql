-- A worker with an ABN no longer skips the photo, name and ID check (Grant, 27 Dec 2026: only real, verified people work).
-- Test accounts (App Review) still skip the ID.
do $$
declare d text := pg_get_functiondef('public.worker_status()'::regprocedure);
  old text := 'or (biz and w.base_suburb_id is not null and exists (select 1 from worker_job_types where worker_id = uid)))';
begin
  if position(old in d) = 0 then raise exception 'pattern not found'; end if;
  execute replace(d, old,
    'or (biz and w.base_suburb_id is not null and exists (select 1 from worker_job_types where worker_id = uid)
             and (steps->>''photo'')::boolean and (idv or coalesce(p.is_test, false))))');
end $$;
