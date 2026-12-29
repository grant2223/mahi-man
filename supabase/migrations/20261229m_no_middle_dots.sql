-- No middle dot anywhere people read (BRAND.md): a comma instead, in payment history and the admin money lists.
do $$ declare f record; begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_gifts','admin_money','payment_history') loop
    execute replace(pg_get_functiondef(f.oid), ' · ', ', ');
  end loop;
end $$;
