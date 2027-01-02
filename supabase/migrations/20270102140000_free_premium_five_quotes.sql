-- Grant, 2 Jan 2027: a new tradie's free Premium covers their first 5 quotes on jobs of $1,000 and up (was: until their first win).
-- Applied live via MCP; this file records it. trade_status and my_trade_credit gained 'free_left' and 'free_quotes';
-- available_jobs_v2 gained 'big' (job value over premium_only_over_cents).
insert into settings(key, value) values ('trade_free_premium_quotes', '5') on conflict (key) do update set value = excluded.value;
create or replace function public.free_big_used(p_worker uuid) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from lead_charges c where c.worker_id = p_worker and c.job_value_cents > public.setting_int('premium_only_over_cents', 99999)
$$;
create or replace function public.free_big_left(p_worker uuid) returns int language sql stable security definer set search_path = public as $$
  select greatest(public.setting_int('trade_free_premium_quotes', 5) - public.free_big_used(p_worker), 0)
$$;
create or replace function public.is_free_premium(p_worker uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_worker is not null and coalesce((select value from settings where key = 'trade_free_premium'), 'off') = 'on'
     and exists (select 1 from workers w where w.id = p_worker and not w.suspended) and public.free_big_left(p_worker) > 0
$$;
drop trigger if exists zz_free_premium_ended on jobs;
drop function if exists public.free_premium_ended();
create or replace function public.free_premium_last_used() returns trigger language plpgsql security definer set search_path = public as $$
declare v_over int := public.setting_int('premium_only_over_cents', 99999); v_n int := public.setting_int('trade_free_premium_quotes', 5);
begin
  if new.job_value_cents > v_over and not public.is_paid_premium(new.worker_id)
     and coalesce((select value from settings where key = 'trade_free_premium'), 'off') = 'on'
     and public.free_big_used(new.worker_id) = v_n then
    perform public.notify(new.worker_id, format('You''ve used your %s free Premium quotes', v_n),
      format('Leads stay free on jobs under %s. Go Premium for %s a year to keep quoting on jobs of %s and up.',
        public.money_txt(v_over + 1), public.money_txt(public.setting_int('premium_year_cents', 99900)), public.money_txt(v_over + 1)),
      '/billing', null, jsonb_build_object('job', new.job_id));
  end if;
  return null;
end $$;
drop trigger if exists zz_free_premium_last_used on lead_charges;
create trigger zz_free_premium_last_used after insert on lead_charges for each row execute function public.free_premium_last_used();
