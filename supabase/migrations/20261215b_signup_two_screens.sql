-- Two-screen business sign-up (15 Dec): one form for both sides.
-- 1. GST is asked later, in Business details, so sign-up can save without it.
-- 2. A Get help business keeps its type, mobile, email and address too.

alter table public.business_accounts
  add column if not exists kind text check (kind in ('sole', 'company')),
  add column if not exists dial text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists address text;

create or replace function public.business_save_details(p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); a text := nullif(regexp_replace(coalesce(p->>'abn', ''), '\D', '', 'g'), '');
  v_kind text := p->>'kind'; v_email text := lower(trim(coalesce(p->>'email', ''))); v_phone text := regexp_replace(coalesce(p->>'phone', ''), '[^\d ]', '', 'g');
begin
  if me is null then raise exception 'Sign in first'; end if;
  if v_kind not in ('sole', 'company') then raise exception 'Select sole trader or company'; end if;
  if a is null or not public.abn_ok(a) then raise exception 'That ABN isn''t valid. Check the 11 digits.'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'Add your business name'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 8 then raise exception 'Add your mobile'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check your email'; end if;
  if length(trim(coalesce(p->>'address', ''))) < 8 then raise exception 'Add your business address'; end if;
  if exists (select 1 from business_members where profile_id = me) then raise exception 'You''re staff on another business account'; end if;
  insert into business_accounts(owner_id, name, abn, abn_only, kind, dial, phone, email, address)
  values (me, left(trim(p->>'name'), 60), a, false, v_kind, left(coalesce(nullif(p->>'dial', ''), '61'), 4), left(trim(v_phone), 20), left(v_email, 120), left(trim(p->>'address'), 120))
  on conflict (owner_id) do update set name = excluded.name, abn = excluded.abn, kind = excluded.kind, dial = excluded.dial,
    phone = excluded.phone, email = excluded.email, address = excluded.address;
end $$;
revoke all on function public.business_save_details(jsonb) from public, anon;
grant execute on function public.business_save_details(jsonb) to authenticated;

create or replace function public.trade_save_business(p jsonb)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_abn text := regexp_replace(coalesce(p->>'abn', ''), '\D', '', 'g'); v_acn text := regexp_replace(coalesce(p->>'acn', ''), '\D', '', 'g');
  v_kind text := p->>'kind'; v_email text := trim(coalesce(p->>'email', '')); v_phone text := regexp_replace(coalesce(p->>'phone', ''), '[^\d ]', '', 'g');
  v_year int := nullif(regexp_replace(coalesce(p->>'established', ''), '\D', '', 'g'), '')::int;
begin
  if not exists (select 1 from workers where id = auth.uid()) then raise exception 'Finish your sign-up first'; end if;
  if v_kind not in ('sole', 'company') then raise exception 'Select sole trader or company'; end if;
  if not public.abn_valid(v_abn) then raise exception 'Check your ABN'; end if;
  -- A company's ACN is the last 9 digits of its ABN, so it's filled in when not given.
  if v_kind = 'company' and v_acn = '' then v_acn := right(v_abn, 9); end if;
  if v_kind = 'company' and length(v_acn) <> 9 then raise exception 'Check your ACN'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'Add your business name'; end if;
  if length(trim(coalesce(p->>'address', ''))) < 8 then raise exception 'Add your business address'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 8 then raise exception 'Add your business phone'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check your business email'; end if;
  if v_year is not null and (v_year < 1900 or v_year > extract(year from now())::int) then raise exception 'Check the year you started'; end if;
  update workers set business_kind = v_kind, abn = v_abn, acn = case when v_kind = 'company' then v_acn end,
    gst = case when p ? 'gst' and (p->>'gst') is not null then (p->>'gst')::boolean else gst end,
    business_name = left(trim(p->>'name'), 60), business_address = left(trim(p->>'address'), 120),
    business_dial = left(coalesce(nullif(p->>'dial', ''), '61'), 4), business_phone = left(trim(v_phone), 20),
    business_email = left(lower(v_email), 120), website = case when p ? 'website' then nullif(left(trim(coalesce(p->>'website', '')), 120), '') else website end,
    established_year = case when p ? 'established' then v_year else established_year end
  where id = auth.uid();
end $function$;
