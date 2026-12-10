-- Going online: two messages still pointed to "You, Reliability", a place that's now Profile, Work, Reliability.
-- One also read "Pay the $50s you owe" (a stray "s" after the amount).
-- Edited in place from the live definition, so nothing else in set_online changes.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.set_online(boolean)'::regprocedure);
  n := replace(d, 'after 3 strikes. See You, Reliability.''', 'after 3 strikes. See Profile, Work, Reliability.''');
  n := replace(n, '''Pay the %s you owe to go online. See You, Reliability.''', '''Pay the % you owe to go online. See Profile, Work, Reliability.''');
  if n = d or n like '%You, Reliability%' or n like '%Pay the \%s%' then raise exception 'set_online: messages not found'; end if;
  execute n;
end $$;
