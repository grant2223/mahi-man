-- Job screen shows "Posted by Scott, 2 hours ago" (31 Dec, Grant): available_jobs_v2 now also sends posted_at.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.available_jobs_v2()'::regprocedure);
  if position('''posted_at''' in d) = 0 then
    d := replace(d, 'jsonb_build_object(''priority'', j.priority,', 'jsonb_build_object(''posted_at'', j.created_at, ''priority'', j.priority,');
    execute d;
  end if;
end $$;
