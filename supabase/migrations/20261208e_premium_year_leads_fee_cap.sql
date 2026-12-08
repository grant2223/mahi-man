-- December pricing, as decided: worker and business fee 10% capped at $150; Premium $999 a year, yearly only;
-- lead prices in 7 steps by job value. No one is on Premium yet, so nothing existing changes.

update settings set value = '15000' where key = 'provider_fee_max_cents';
update settings set value = '99900' where key = 'premium_year_cents';
insert into settings(key, value) values ('lead_prices',
 '[{"upto":100000,"cents":1000},{"upto":250000,"cents":2000},{"upto":500000,"cents":3000},{"upto":1000000,"cents":6000},{"upto":2500000,"cents":10000},{"upto":5000000,"cents":15000},{"upto":null,"cents":20000}]')
on conflict (key) do update set value = excluded.value;

-- A lead's price comes from the lead_prices steps (Admin edits them), not four fixed settings.
create or replace function public.lead_price_cents(p_value integer)
 returns integer language sql stable security definer set search_path to 'public' as $f$
  select coalesce((
    select (x->>'cents')::int from jsonb_array_elements(coalesce((select value::jsonb from settings where key = 'lead_prices'), '[]'::jsonb)) with ordinality t(x, i)
    where x->>'upto' is null or coalesce(p_value, 0) <= (x->>'upto')::bigint
    order by i limit 1), 2000)
$f$;

do $patch$
declare d text; n text;
begin
  -- my_leads shows the same steps
  d := pg_get_functiondef('public.my_leads'::regproc);
  n := regexp_replace(d, $re$jsonb_build_array\(\s*jsonb_build_object\('upto', public\.setting_int\('lead_1_upto_cents'.*?'cents', public\.setting_int\('lead_4_cents', 10000\)\)\)$re$,
        $rp$coalesce((select value::jsonb from settings where key = 'lead_prices'), '[]'::jsonb)$rp$);
  if n = d then raise exception 'my_leads: lead steps not found'; end if;
  execute n;

  -- Premium is yearly only: any request (old apps ask for monthly) becomes the yearly order
  d := pg_get_functiondef('public.premium_request'::regproc);
  n := replace(d, $a$if p_billing not in ('month', 'year') then raise exception 'Select monthly or yearly'; end if;$a$, $b$p_billing := 'year';$b$);
  if n = d then raise exception 'premium_request: billing check not found'; end if;
  execute n;

  d := pg_get_functiondef('public.trade_renewals'::regproc);
  n := replace(d, $a$then Premium is %s a month. Stop any time in How you pay.', to_char(p.renews_at, 'FMDy FMDD Mon'), public.money_txt(public.setting_int('premium_month_cents', 9700)))$a$,
                  $b$then Premium is %s a year. Stop any time in How you pay.', to_char(p.renews_at, 'FMDy FMDD Mon'), public.money_txt(public.setting_int('premium_year_cents', 99900)))$b$);
  n := replace(n, $a$case when p.billing = 'year' then public.setting_int('premium_year_cents', 97000) else public.setting_int('premium_month_cents', 9700) end$a$,
                  $b$public.setting_int('premium_year_cents', 99900)$b$);
  if n = d then raise exception 'trade_renewals: nothing replaced'; end if;
  execute n;

  d := pg_get_functiondef('public.upsell_status'::regproc);
  n := replace(d, $a$'premium_cents', public.setting_int('premium_month_cents', 9700)$a$, $b$'premium_cents', public.setting_int('premium_year_cents', 99900)$b$);
  if n = d then raise exception 'upsell_status: premium price not found'; end if;
  execute n;

  d := pg_get_functiondef('public.trade_win_fee'::regproc);
  n := replace(d, $a$Go Premium for %s a month and keep 100%%.$a$, $b$Go Premium for %s a year and keep 100%%.$b$);
  n := replace(n, $a$public.money_txt(public.setting_int('premium_month_cents', 9700))),$a$, $b$public.money_txt(public.setting_int('premium_year_cents', 99900))),$b$);
  if n = d then raise exception 'trade_win_fee: premium line not found'; end if;
  execute n;
end $patch$;
