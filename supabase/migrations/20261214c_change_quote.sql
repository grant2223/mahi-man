-- Change a sent quote while the customer hasn't chosen yet: price, note and when they can come.
-- Same rules as sending one (offer_job). The quote keeps its place and its closing time; no new lead is charged.
-- The customer is told the quote changed.

-- The job and the tradie's current quote, so the quote form can open prefilled (workers can't read jobs directly).
create or replace function public.quote_for_change(p_job uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', j.id, 'job_name', coalesce(j.title, jt.name), 'suburb', s.name,
    'distance_km', round(public.km_between(w.base_suburb_id, j.suburb_id)::numeric, 1),
    'asap', j.asap, 'start_at', j.start_at, 'details', j.details, 'trade', j.trade, 'priority', j.priority,
    'customer_name', split_part(p.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(p.full_name, ' ', 2), ''), 1) || '.', ''),
    'customer_verified', p.id_status = 'verified',
    'business_name', (select nullif(trim(b.name), '') from public.business_account_of(j.customer_id) b where b.id is not null),
    'band', to_jsonb(public.job_band(j)),
    'types', coalesce((select jsonb_agg(t.name order by t.sort) from skill_types t where t.id = any(j.skill_type_ids)), '[]'::jsonb),
    'price_cents', o.price_cents, 'included', o.included, 'can_come_at', o.can_come_at)
  from job_offers o
  join workers w on w.id = o.worker_id
  join jobs j on j.id = o.job_id
  join job_types jt on jt.id = j.job_type_id
  join suburbs s on s.id = j.suburb_id
  join profiles p on p.id = j.customer_id
  where o.job_id = p_job and o.worker_id = auth.uid() and o.status = 'pending' and o.price_cents is not null
    and o.expires_at > now() and j.status = 'searching' and j.trade
$$;

-- p: {"price_cents": int, "included": text, "can_come_at": timestamptz}
create or replace function public.quote_change(p_job uuid, p jsonb)
returns timestamptz
language plpgsql
security definer
set search_path to 'public'
as $$
declare w workers; j jobs; o job_offers; v_qbcc int; v_price int; v_at timestamptz; v_note text; n text;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  select * into o from job_offers where job_id = p_job and worker_id = w.id for update;
  if not found or o.price_cents is null then raise exception 'You haven''t sent a quote for this job'; end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'searching' or o.status <> 'pending' or o.expires_at <= now() then
    raise exception 'This quote can''t be changed any more'; end if;
  if not j.trade then raise exception 'This quote can''t be changed any more'; end if;
  if public.provider_owing(w.id) >= public.setting_int('provider_block_owing_cents', 5000) then
    raise exception 'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep taking jobs.', public.money_txt(public.provider_owing(w.id));
  end if;

  begin
    v_price := nullif(p->>'price_cents', '')::int;
    v_at := nullif(p->>'can_come_at', '')::timestamptz;
  exception when others then raise exception 'Add your price';
  end;
  v_note := nullif(left(trim(coalesce(p->>'included', '')), 200), '');

  if w.business_kind is null or coalesce(w.business_address, '') = '' or coalesce(w.business_email, '') = '' then raise exception 'Finish your business profile to quote on this job'; end if;
  if coalesce(trim(w.business_name), '') = '' then raise exception 'Add your business name to quote on this job'; end if;
  if coalesce(w.abn, '') = '' then raise exception 'Add your ABN to quote on this job'; end if;
  if w.insurance_expiry is null or w.insurance_expiry < current_date then raise exception 'Add your public liability insurance to quote on this job'; end if;
  if v_price > public.setting_int('qbcc_over_cents', 330000)
     and exists (select 1 from skills k where k.id = any(j.skill_ids) and k.qbcc_over) then
    select id into v_qbcc from credential_types where name = 'QBCC licence';
    if v_qbcc is null or not public.has_credential(w.id, v_qbcc) then
      raise exception 'Quotes over $% need a QBCC licence', to_char(public.setting_int('qbcc_over_cents', 330000) / 100, 'FM9,999,999');
    end if;
  end if;
  if not public.worker_eligible(w, j) or public.blocked_between(w.id, j.customer_id) then raise exception 'This job is not available to you'; end if;
  if v_price is null or v_price < 2000 or v_price > 5000000 then raise exception 'Add your price'; end if;
  if v_at is null or v_at < now() - interval '5 minutes' or v_at > now() + interval '14 days' then raise exception 'Select when you can come'; end if;

  if v_price = o.price_cents and v_note is not distinct from o.included and v_at = o.can_come_at then return o.expires_at; end if;

  update job_offers set price_cents = v_price, included = v_note, can_come_at = v_at
  where job_id = p_job and worker_id = w.id;

  n := public.first_name(w.id);
  perform public.notify(j.customer_id, format('%s changed their quote, $%s', n, v_price / 100),
    format('Can come %s.', to_char(v_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am')) || coalesce(' ' || v_note, ''),
    '/job/' || j.id, null, jsonb_build_object('job', j.id, 'worker', w.id, 'name', n));
  return o.expires_at;
end $$;

revoke all on function public.quote_for_change(uuid) from public, anon;
revoke all on function public.quote_change(uuid, jsonb) from public, anon;
grant execute on function public.quote_for_change(uuid) to authenticated;
grant execute on function public.quote_change(uuid, jsonb) to authenticated;
