-- Tradie jobs have no booking fee. In invoice mode a tradie job was marked 'invoice' and billed 10% of the chosen quote
-- ($2 to $10) when the customer selected it. Found in the 8 Dec real-world test; no tradie job had been charged.
create or replace function public.job_fee_on_insert()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare f int; m text := public.fee_mode_now();
begin
  new.fee_rule := coalesce(new.fee_rule, public.fee_rule_now());
  if new.trade then
    new.fee_cents := 0; new.fee_status := 'none';
  elsif m = 'invoice' then
    select amount into f from public.fee_quote(new.customer_id, new.price_cents, new.fee_rule);
    new.fee_cents := coalesce(f, 0); new.fee_status := case when coalesce(f, 0) > 0 then 'invoice' else 'none' end;
  elsif m = 'on_choose' then
    select amount into f from public.fee_quote(new.customer_id, new.price_cents, new.fee_rule);
    new.fee_cents := coalesce(f, 0);
    new.fee_status := case when f > 0 then 'due' else 'none' end;
    if f > 0 and (select card_pm from profiles where id = new.customer_id) is null then
      raise exception 'Add a card for the booking fee';
    end if;
  end if;
  return new;
end $function$;
