-- Offers for members (Grant, 11 Dec): a business on Get work Premium or Mahi Man for Business lists one offer for free,
-- from the console. Featuring it is an add-on, partner_feature_cents a month. Businesses not on Mahi Man keep the paid
-- partner plans (Partner and Featured) from mahiman.app/partners.
alter table partners add column if not exists owner_id uuid references auth.users(id) on delete cascade;
create unique index if not exists partners_owner on partners(owner_id) where owner_id is not null;
alter table partners add column if not exists featured_until date;
alter table partners add column if not exists feature_on boolean not null default false;
alter table partners alter column abn drop not null;
alter table partner_invoices add column if not exists kind text not null default 'plan';
insert into settings(key, value) values ('partner_feature_cents', '14900') on conflict (key) do nothing;

create or replace function public.offer_member(p uuid) returns boolean language sql stable security definer set search_path to 'public'
as $$ select p is not null and (public.is_premium(p) or public.is_business(p)) $$;

-- Showing: a member's offer runs while their plan does; a partner's while it's paid.
create or replace function public.partner_showing(p partners) returns boolean language sql stable
as $function$
  select p.status = 'live' and (p.offer_until is null or p.offer_until >= current_date)
    and case when p.owner_id is not null then public.offer_member(p.owner_id)
             else p.paid_until is not null and p.paid_until + public.setting_int('partner_grace_days', 7) >= current_date end
$function$;

create or replace function public.partner_featured(p partners) returns boolean language sql stable
as $$ select case when p.owner_id is not null then coalesce(p.featured_until >= current_date, false) else p.plan = 'featured' end $$;

create or replace function public.partner_json(p partners)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object('id', p.id, 'business', p.business_name, 'title', p.offer_title, 'terms', p.offer_terms, 'until', p.offer_until,
    'audience', p.audience, 'featured', public.partner_featured(p), 'type', p.business_type, 'photo', p.photo_path, 'address', p.address,
    'suburb', (select name from suburbs where id = p.suburb_id), 'lat', (select lat from suburbs where id = p.suburb_id), 'lng', (select lng from suburbs where id = p.suburb_id),
    'phone', p.phone, 'website', p.website, 'after_line', p.after_job_line,
    'km', case when p.suburb_id is not null and public.my_suburb() is not null then round(public.km_between(public.my_suburb(), p.suburb_id)::numeric, 0) end)
$function$;

create or replace function public.partner_after_job(p_job uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare j jobs; v_cat int; v_area int; p partners;
begin
  select * into j from jobs where id = p_job and auth.uid() in (customer_id, worker_id);
  if not found or not public.is_plus(auth.uid()) then return null; end if;
  select category_id into v_cat from job_types where id = j.job_type_id;
  select area_id into v_area from suburbs where id = j.suburb_id;
  select x.* into p from partners x join suburbs s on s.id = x.suburb_id
  where public.partner_showing(x) and v_cat = any(x.category_ids) and s.area_id = v_area
  order by public.partner_featured(x) desc, random() limit 1;
  if not found then return null; end if;
  insert into partner_events(partner_id, user_id, kind) values (p.id, auth.uid(), 'view') on conflict do nothing;
  return public.partner_json(p);
end $function$;

-- Renewals: partners pay their plan monthly; members only pay to keep featuring.
create or replace function public.partner_renewals() returns void language sql security definer set search_path to 'public'
as $function$
  insert into partner_invoices(partner_id, period_start, amount_cents, kind)
  select p.id, p.paid_until, public.setting_int(case when p.plan = 'featured' then 'partner_featured_cents' else 'partner_cents' end, 9900), 'plan'
  from partners p where p.owner_id is null and p.status = 'live' and p.paid_until <= current_date + 7
    and not exists (select 1 from partner_invoices i where i.partner_id = p.id and i.status = 'requested');
  insert into partner_invoices(partner_id, period_start, amount_cents, kind)
  select p.id, p.featured_until, public.setting_int('partner_feature_cents', 14900), 'feature'
  from partners p where p.owner_id is not null and p.feature_on and p.status = 'live' and p.featured_until <= current_date + 7
    and not exists (select 1 from partner_invoices i where i.partner_id = p.id and i.status = 'requested');
$function$;

create or replace function public.offer_launch_alert(p partners) returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_area int; u uuid;
begin
  select area_id into v_area from suburbs where id = p.suburb_id;
  for u in select pr.id from profiles pr where public.is_plus(pr.id) and pr.area_id = v_area loop
    perform public.notify(u, format('New offer: %s', p.offer_title), format('From %s. Tap to see it.', p.business_name), '/offers/' || p.id, null, jsonb_build_object('offer', p.id, 'kind', 'offers'));
  end loop;
end $function$;

create or replace function public.admin_partner_paid(p_invoice bigint)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare i partner_invoices; p partners;
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  select * into i from partner_invoices where id = p_invoice for update;
  if not found or i.status <> 'requested' then raise exception 'That invoice isn''t waiting'; end if;
  update partner_invoices set status = 'paid', paid_at = now() where id = p_invoice;
  select * into p from partners where id = i.partner_id;
  if i.kind = 'feature' then
    update partners set featured_until = (greatest(coalesce(featured_until, current_date), current_date) + interval '1 month')::date where id = p.id;
    if not exists (select 1 from partner_invoices x where x.partner_id = p.id and x.kind = 'feature' and x.status = 'paid' and x.id <> i.id) then
      perform public.offer_launch_alert(p);
    end if;
    return;
  end if;
  update partners set status = 'live', live_at = coalesce(live_at, now()),
    paid_until = (greatest(coalesce(paid_until, current_date), current_date) + interval '1 month')::date where id = p.id;
  if p.plan = 'featured' and p.live_at is null then perform public.offer_launch_alert(p); end if;
end $function$;

-- The member's own offer, for the console.
create or replace function public.my_offer() returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare p partners; i partner_invoices;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from partners where owner_id = auth.uid();
  select * into i from partner_invoices where partner_id = p.id and kind = 'feature' and status = 'requested' order by created_at desc limit 1;
  return jsonb_build_object('member', public.offer_member(auth.uid()), 'feature_cents', public.setting_int('partner_feature_cents', 14900),
    'offer', case when p.id is null then null else to_jsonb(p) - 'note' - 'abn' || jsonb_build_object('showing', public.partner_showing(p), 'featured', public.partner_featured(p),
      'views_30', (select count(*) from partner_events e where e.partner_id = p.id and e.kind = 'view' and e.day > current_date - 30),
      'taps_30', (select count(*) from partner_events e where e.partner_id = p.id and e.kind = 'tap' and e.day > current_date - 30),
      'uses_30', (select count(*) from partner_events e where e.partner_id = p.id and e.kind = 'use' and e.day > current_date - 30)) end,
    'invoice', case when i.id is null then null else jsonb_build_object('id', i.id, 'reference', 'PA-' || i.id, 'amount', i.amount_cents, 'pay', public.pay_details()) end);
end $function$;

create or replace function public.my_offer_save(p jsonb) returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_abn text; v_terms text[];
begin
  if not public.offer_member(auth.uid()) then raise exception 'Offers come with Premium or a Business plan'; end if;
  if length(trim(coalesce(p->>'business_name', ''))) < 2 then raise exception 'Add your business name'; end if;
  if length(trim(coalesce(p->>'business_type', ''))) < 2 then raise exception 'Add your type of business'; end if;
  if length(trim(coalesce(p->>'offer_title', ''))) < 4 then raise exception 'Say what the offer is'; end if;
  if length(trim(coalesce(p->>'offer_code', ''))) < 3 then raise exception 'Add a code people quote, like MAHI10'; end if;
  if nullif(p->>'suburb_id', '') is null then raise exception 'Pick your suburb'; end if;
  if length(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g')) < 8 then raise exception 'Add a phone number people can call'; end if;
  if nullif(p->>'photo_path', '') is null then raise exception 'Add a photo'; end if;
  select array(select trim(x) from jsonb_array_elements_text(coalesce(p->'offer_terms', '[]'::jsonb)) x where trim(x) <> '') into v_terms;
  select coalesce(w.abn, b.abn) into v_abn from (select 1) z left join workers w on w.id = auth.uid() left join business_accounts b on b.owner_id = auth.uid();
  insert into partners as x (owner_id, business_name, abn, contact_name, email, phone, business_type, website, plan, status, offer_title, offer_terms, offer_code,
    offer_until, audience, category_ids, address, suburb_id, photo_path, decided_at, live_at, note)
  values (auth.uid(), trim(p->>'business_name'), v_abn, (select full_name from profiles where id = auth.uid()), (select email from auth.users where id = auth.uid()),
    trim(p->>'phone'), trim(p->>'business_type'), nullif(trim(p->>'website'), ''), 'partner', 'live', trim(p->>'offer_title'), v_terms, upper(trim(p->>'offer_code')),
    nullif(p->>'offer_until', '')::date, 'both', array(select (jsonb_array_elements_text(coalesce(p->'category_ids', '[]'::jsonb)))::int), nullif(trim(p->>'address'), ''),
    (p->>'suburb_id')::int, p->>'photo_path', now(), now(), 'Member offer, free with their plan')
  on conflict (owner_id) where owner_id is not null do update set business_name = excluded.business_name, phone = excluded.phone, business_type = excluded.business_type,
    website = excluded.website, offer_title = excluded.offer_title, offer_terms = excluded.offer_terms, offer_code = excluded.offer_code, offer_until = excluded.offer_until,
    category_ids = excluded.category_ids, address = excluded.address, suburb_id = excluded.suburb_id, photo_path = excluded.photo_path,
    status = case when x.status = 'stopped' and x.note = 'Stopped by Mahi Man' then x.status else 'live' end;
end $function$;

create or replace function public.my_offer_stop(p_on boolean) returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  update partners set status = case when p_on then 'live' else 'stopped' end
   where owner_id = auth.uid() and not (p_on and note = 'Stopped by Mahi Man');
end $function$;

-- Feature it: raise the month's invoice (or return the open one). It shows as featured while the payment is checked.
create or replace function public.my_offer_feature(p_on boolean default true) returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare p partners; i partner_invoices;
begin
  select * into p from partners where owner_id = auth.uid();
  if p.id is null then raise exception 'Save your offer first'; end if;
  update partners set feature_on = p_on where id = p.id;
  if not p_on then
    update partner_invoices set status = 'cancelled' where partner_id = p.id and kind = 'feature' and status = 'requested';
    return null;
  end if;
  select * into i from partner_invoices where partner_id = p.id and kind = 'feature' and status = 'requested' order by created_at desc limit 1;
  if not found then
    insert into partner_invoices(partner_id, period_start, amount_cents, kind)
    values (p.id, greatest(coalesce(p.featured_until, current_date), current_date), public.setting_int('partner_feature_cents', 14900), 'feature') returning * into i;
  end if;
  return jsonb_build_object('id', i.id, 'reference', 'PA-' || i.id, 'amount', i.amount_cents, 'pay', public.pay_details());
end $function$;

create or replace function public.my_offer_feature_claim(p_id bigint, p_proof text, p_paid_on date, p_paid_part text, p_paid_from text) returns void
 language plpgsql security definer set search_path to 'public'
as $function$
declare i partner_invoices; p partners;
begin
  perform public.claim_check(p_proof, p_paid_on, p_paid_part, p_paid_from);
  select v.* into i from partner_invoices v join partners x on x.id = v.partner_id where v.id = p_id and x.owner_id = auth.uid() and v.status = 'requested';
  if not found then return; end if;
  select * into p from partners where id = i.partner_id;
  update partners set featured_until = greatest(coalesce(featured_until, current_date), current_date + 1) where id = p.id;
  perform public.alert_money_team('Featured offer payment to check', public.claim_line(auth.uid(), i.amount_cents, 'PA-' || i.id, 'Featured offer', p_paid_on, p_paid_part, p_paid_from, p_proof));
end $function$;

-- Admin stop wins over the member's own switch.
create or replace function public.admin_partner_stop(p_id bigint) returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.staff_can('money') then raise exception 'Admins only'; end if;
  update partners set status = 'stopped', note = case when owner_id is not null then 'Stopped by Mahi Man' else note end where id = p_id;
  update partner_invoices set status = 'cancelled' where partner_id = p_id and status = 'requested';
end $function$;

do $$
declare d text;
begin
  select pg_get_functiondef('public.admin_partner_restart'::regproc) into d;
  d := replace(d, $q$if p.status <> 'stopped' then raise exception 'Only stopped partners can restart'; end if;$q$,
    $q$if p.status <> 'stopped' then raise exception 'Only stopped partners can restart'; end if;
  if p.owner_id is not null then update partners set status = 'live', note = 'Member offer, free with their plan' where id = p_id; return; end if;$q$);
  execute d;
end $$;

-- Members upload their offer photo to the brand bucket, in their own folder.
drop policy if exists "brand offer photo own" on storage.objects;
create policy "brand offer photo own" on storage.objects for insert to authenticated
  with check (bucket_id = 'brand' and (storage.foldername(name))[1] = 'offer-' || auth.uid()::text);

-- Admin lists: a member offer shows as live while their plan runs; money says what a featured-offer invoice is for.
do $$
declare d text;
begin
  select pg_get_functiondef('public.admin_partners'::regproc) into d;
  d := replace(d, $q$when 'live' then p.status = 'live' and p.paid_until >= current_date$q$, $q$when 'live' then public.partner_showing(p)$q$);
  execute d;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'admin_money' and p.pronamespace = 'public'::regnamespace;
  d := replace(d, $q$'Partner · ' || initcap(pa.plan)$q$, $q$case when v.kind = 'feature' then 'Featured offer, ' || case when pa.owner_id is not null then 'member' else 'partner' end else 'Partner, ' || initcap(pa.plan) end$q$);
  execute d;
end $$;

grant execute on function public.my_offer(), public.my_offer_save(jsonb), public.my_offer_stop(boolean), public.my_offer_feature(boolean),
  public.my_offer_feature_claim(bigint, text, date, text, text) to authenticated;
