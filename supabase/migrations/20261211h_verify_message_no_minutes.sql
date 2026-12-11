-- Copy only: never promise minutes. Same function, one message changed.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'create_job';
  d := replace(d, 'Verify your ID to keep booking. It takes about 2 minutes.', 'Verify your ID to keep booking.');
  execute d;
end $$;
