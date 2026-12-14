-- Sign-up asks only what's needed to look around (15 Dec): sole trader or company, business name, and how to reach them.
-- ABN and address are asked later, in the console, before quoting or paying.
create or replace function public.business_signup(p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); v_kind text := p->>'kind'; v_name text := left(trim(coalesce(p->>'name', '')), 60);
  v_dial text := left(regexp_replace(coalesce(p->>'dial', '61'), '\D', '', 'g'), 4); v_phone text := left(regexp_replace(coalesce(p->>'phone', ''), '[^\d ]', '', 'g'), 20);
  v_email text := left(lower(trim(coalesce(p->>'email', ''))), 120);
begin
  if me is null then raise exception 'Sign in first'; end if;
  if v_kind not in ('sole', 'company') then raise exception 'Select sole trader or company'; end if;
  if length(v_name) < 2 then raise exception 'Add your business name'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 6 then raise exception 'Add your mobile'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check your email'; end if;
  if p->>'side' = 'work' then
    update profiles set is_worker = true where id = me;
    insert into workers(id) values (me) on conflict do nothing;
    update workers set business_kind = v_kind, business_name = v_name, business_dial = coalesce(nullif(v_dial, ''), '61'),
      business_phone = v_phone, business_email = coalesce(nullif(business_email, ''), v_email) where id = me;
  elsif p->>'side' = 'help' then
    if exists (select 1 from business_members where profile_id = me) then raise exception 'You''re staff on another business account'; end if;
    insert into business_accounts(owner_id, name, abn_only, kind, dial, phone, email)
    values (me, v_name, false, v_kind, coalesce(nullif(v_dial, ''), '61'), v_phone, v_email)
    on conflict (owner_id) do update set name = excluded.name, kind = excluded.kind, dial = excluded.dial, phone = excluded.phone,
      email = coalesce(nullif(business_accounts.email, ''), excluded.email);
  else raise exception 'Choose Find helpers or Find work';
  end if;
end $function$;
revoke all on function public.business_signup(jsonb) from public, anon;
grant execute on function public.business_signup(jsonb) to authenticated;
