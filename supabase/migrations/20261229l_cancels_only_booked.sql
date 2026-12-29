-- Cancelling a job nobody has taken yet costs no one anything, so it never counts towards the posting pause (Grant, 29 Dec).
create or replace function public.customer_cancels_30(p uuid) returns integer language sql stable security definer set search_path to 'public' as $function$
  select count(*)::int from jobs where customer_id = p and cancelled_by = 'customer' and cancel_kind in ('free','fee')
    and worker_id is not null and cancelled_at > now() - interval '30 days';
$function$;
create or replace function public.customer_post_paused_until(p uuid) returns timestamp with time zone language sql stable security definer set search_path to 'public' as $function$
  select case when public.customer_cancels_30(p) >= public.setting_int('customer_free_cancels_30', 3)
    and max(cancelled_at) + make_interval(days => public.setting_int('customer_cancel_pause_days', 7)) > now()
    then max(cancelled_at) + make_interval(days => public.setting_int('customer_cancel_pause_days', 7)) end
  from jobs where customer_id = p and cancelled_by = 'customer' and cancel_kind in ('free','fee')
    and worker_id is not null and cancelled_at > now() - interval '30 days';
$function$;
