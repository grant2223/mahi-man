-- Lead price break points from Grant (16 Dec): $20 for jobs under $500, $50 from $500 to $1,999, Premium from $2,000.
update settings set value = '[{"upto":49999,"cents":2000},{"upto":199999,"cents":5000},{"upto":null,"cents":5000}]' where key = 'lead_prices';
update settings set value = '199999' where key = 'premium_only_over_cents';

-- The Premium-only message counts from the first Premium dollar: "Jobs of $2,000 and up".
create or replace function public.lead_take(p_worker uuid, j jobs)
 returns int language plpgsql security definer set search_path to 'public'
as $f$
declare v_price int; v_value int; v_over int := public.setting_int('premium_only_over_cents', 199999);
begin
  if public.is_premium(p_worker) then return 0; end if;
  v_value := public.job_value_cents(j);
  if v_value is not null and v_value > v_over then
    raise exception 'PREMIUM_ONLY: Jobs of % and up are for Premium members.', public.money_txt(v_over + 1);
  end if;
  v_price := public.job_lead_cents(j);
  if public.trade_balance(p_worker) < v_price then
    raise exception 'TOPUP: This lead is %. You have % in credit. Top up to get it.', public.money_txt(v_price), public.money_txt(public.trade_balance(p_worker));
  end if;
  insert into trade_credit(worker_id, delta_cents, kind, job_id, note) values (p_worker, -v_price, 'lead', j.id, coalesce(j.title, 'Lead'));
  return v_price;
end $f$;
revoke execute on function public.lead_take(uuid, jobs) from public, anon, authenticated;
