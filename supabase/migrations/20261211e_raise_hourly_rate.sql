-- Raising the budget on an hourly job changed the total but not the hourly rate ($38 an hour x 4 = $152 shown,
-- $172 charged). The hourly rate now follows the total. Open hourly jobs already raised are put right.
CREATE OR REPLACE FUNCTION public.raise_job_price(p_job uuid, p_add_cents integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs; f int; m text := public.fee_mode_now();
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found or j.status <> 'searching' then raise exception 'Only an open job can change its price'; end if;
  if j.trade then raise exception 'Businesses send their own price'; end if;
  if p_add_cents < 500 or p_add_cents > 50000 then raise exception 'Add between $5 and $500'; end if;
  j.price_cents := j.price_cents + p_add_cents;
  if j.price_unit = 'hour' and coalesce(j.unit_qty, 0) > 0 then
    j.unit_price_cents := round(j.price_cents / j.unit_qty)::int;
  end if;
  -- The connection fee follows the price, the same way it was worked out when the job was posted.
  if m = 'invoice' and j.fee_status in ('invoice', 'none') then
    select amount into f from public.fee_quote(j.customer_id, j.price_cents, j.fee_rule);
    j.fee_cents := coalesce(f, 0); j.fee_status := case when coalesce(f, 0) > 0 then 'invoice' else 'none' end;
  elsif m = 'on_choose' and j.fee_status = 'due' then
    j.fee_cents := (select amount from public.fee_quote(j.customer_id, j.price_cents, j.fee_rule));
  end if;
  update jobs set price_cents = j.price_cents, unit_price_cents = j.unit_price_cents, fee_cents = j.fee_cents, fee_status = j.fee_status where id = p_job;
  if j.quote_cap is not null and j.closes_at is not null and j.closes_at <= now() then
    update jobs set closes_at = public.reply_window_end(j, now()), decide_by = public.reply_window_end(j, now()) + interval '48 hours'
     where id = p_job returning * into j;
  end if;
  perform public.notify_new_job(j);
  return j.price_cents;
end $function$;

update jobs set unit_price_cents = round(price_cents / unit_qty)::int
 where status = 'searching' and not trade and price_unit = 'hour' and unit_qty > 0
   and unit_price_cents is not null and abs(unit_price_cents * unit_qty - price_cents) >= 100;
