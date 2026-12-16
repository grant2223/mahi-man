-- With the Plus rule on (16 Dec), helping-hand jobs under $100 are free and bigger ones need Plus: there is no booking fee.
-- Pilot mode used to force 'invoice' here, so every job was still invoiced a booking fee. The rule now wins.
create or replace function public.fee_mode_now()
returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when coalesce((select value from settings where key = 'plus_rule_on'), 'off') = 'on' then 'off'
    when public.pilot() then 'invoice'
    else coalesce((select value from settings where key = 'fee_mode'), 'off') end
$$;
