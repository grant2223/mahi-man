-- Functions that change a person's own data only run for signed-in users. Signed out, they used to run with no user,
-- change nothing and report success. Now the call is refused, so the app shows the failure.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prosrc ~* 'auth\.uid\(\)' and p.prosrc ~* '\m(update|insert|delete)\M'
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('app_open', 'partner_offers', 'partner_offer', 'partner_used', 'log_staff_change')
      and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon', r.fn);
    execute format('grant execute on function %s to authenticated, service_role', r.fn);
  end loop;
end $$;
