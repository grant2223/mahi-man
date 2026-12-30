-- No commission, ever (Grant): Mahi Man takes nothing from any job. Workers and businesses keep 100%;
-- tradies pay only for leads or Premium. The old "Mahi Man takes 10%" provider fee is always 0.
create or replace function public.provider_fee_for(p_price integer) returns integer
language sql stable security definer set search_path to 'public' as $$ select 0 $$;
-- Kept at 0, not deleted: trade_prices falls back to 20% when the keys are missing.
insert into public.settings(key, value) values ('provider_fee_percent', '0'), ('provider_fee_max_cents', '0')
on conflict (key) do update set value = excluded.value;
