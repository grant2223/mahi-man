-- A job cancelled before it was posted never counts toward the "N cancels in 30 days" pause.
-- Before: a job still waiting to be paid for ('awaiting_payment') was cancelled as kind 'free',
-- and customer_cancels_30 counts kinds 'free' and 'fee', so it used up one of the customer's cancels.
-- Now it's kind 'unposted', which nothing counts. Only posted jobs (searching onwards) count.
-- Also clears the kind on any past unposted cancels so they stop counting today.

create or replace function public.cancel_terms_for(j jobs)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare fee int := public.setting_int('cancel_fee_cents', 2000); late int := public.setting_int('late_minutes', 15);
  win int := public.setting_int('on_way_window_minutes', 60); t trips; on_way boolean;
begin
  if j.status = 'awaiting_payment' then return jsonb_build_object('kind', 'unposted'); end if;
  if j.status = 'searching' then return jsonb_build_object('kind', 'free'); end if;
  if j.status <> 'accepted' then return jsonb_build_object('kind', 'started'); end if;
  if j.eta_changed_at is not null and j.eta_ok_at is null then return jsonb_build_object('kind', 'new_time'); end if;
  on_way := j.arrived_at is not null or (j.on_way_at is not null and (j.asap or now() >= j.start_at - make_interval(mins => win)));
  if on_way then
    if j.arrived_at is null and now() > j.eta_at + make_interval(mins => late) then
      return jsonb_build_object('kind', 'late', 'minutes_late', floor(extract(epoch from now() - j.eta_at) / 60));
    end if;
    select * into t from trips where job_id = j.id;
    if j.arrived_at is null and found and now() - j.on_way_at > interval '10 minutes' and j.on_way_lat is not null
       and public.km_ll(j.on_way_lat, j.on_way_lng, t.lat, t.lng) < 0.3 then
      return jsonb_build_object('kind', 'not_moving');
    end if;
    return jsonb_build_object('kind', 'fee', 'fee_cents', fee, 'set_off_at', coalesce(j.on_way_at, j.arrived_at));
  end if;
  if now() > coalesce(j.eta_at, j.start_at) + make_interval(mins => late) then
    return jsonb_build_object('kind', 'no_show', 'minutes_late', floor(extract(epoch from now() - coalesce(j.eta_at, j.start_at)) / 60));
  end if;
  return jsonb_build_object('kind', 'free');
end $function$;

-- Past cancels of jobs that were never posted: they were never searching, so no searching_at.
update jobs set cancel_kind = 'unposted'
 where status = 'cancelled' and cancelled_by = 'customer' and cancel_kind = 'free' and searching_at is null;
