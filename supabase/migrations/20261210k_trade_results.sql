-- Get work console: a tradie's own results. How much work reaches them, what they quote and win, by kind of work,
-- and the Best quality jobs in their trades they could not see (so they know what Premium and Best quality are worth).
-- my_offers only lists the last 3 days and never the jobs won, so the console's "won" figures need this.
create or replace function public.trade_results(p_days integer default 90)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare w workers; v_from timestamptz; v jsonb;
begin
  select * into w from workers where id = auth.uid();
  if not found then raise exception 'Finish your sign-up first'; end if;
  p_days := least(greatest(coalesce(p_days, 90), 7), 366);
  v_from := now() - make_interval(days => p_days);
  with
  sent as (select a.job_id from job_alerted a join jobs j on j.id = a.job_id and j.trade where a.worker_id = w.id and a.at >= v_from),
  quoted as (select o.job_id, o.status, o.price_cents, o.created_at from job_offers o join jobs j on j.id = o.job_id and j.trade
             where o.worker_id = w.id and o.created_at >= v_from and o.status <> 'withdrawn'),
  won as (select q.*, coalesce(q.price_cents, j.price_cents, 0) cents, coalesce(j.accepted_at, q.created_at) at from quoted q join jobs j on j.id = q.job_id
          where q.status = 'chosen' and j.status::text <> 'cancelled'),
  passed as (select p.job_id from job_passes p join jobs j on j.id = p.job_id and j.trade where p.worker_id = w.id and p.created_at >= v_from),
  kinds as (
    select coalesce(c.name, 'Other') kind,
      count(distinct s.job_id) filter (where s.job_id is not null) sent,
      count(distinct q.job_id) quoted,
      count(distinct wn.job_id) won,
      coalesce(sum(wn.cents), 0) earned
    from (select job_id from sent union select job_id from quoted) x
    join jobs j on j.id = x.job_id join job_types jt on jt.id = j.job_type_id left join categories c on c.id = jt.category_id
    left join sent s on s.job_id = x.job_id
    left join quoted q on q.job_id = x.job_id
    left join won wn on wn.job_id = x.job_id
    group by 1),
  locked as (
    select j.id, coalesce((j.budget_min_cents + j.budget_max_cents) / 2, j.budget_max_cents, j.price_cents, 0) cents
    from jobs j where j.trade and j.priority = 'best' and j.created_at >= v_from
      and public.trade_fit(w, j) and not public.trade_open_to(w, j)),
  weeks as (
    select g.wk,
      (select count(*) from quoted q where date_trunc('week', q.created_at) = g.wk) quoted,
      (select count(*) from won wn where date_trunc('week', wn.at) = g.wk) won,
      (select coalesce(sum(cents), 0) from won wn where date_trunc('week', wn.at) = g.wk) earned
    from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') g(wk))
  select jsonb_build_object(
    'days', p_days,
    'sent', (select count(distinct job_id) from sent),
    'quoted', (select count(distinct job_id) from quoted),
    'won', (select count(*) from won),
    'earned_cents', (select coalesce(sum(cents), 0) from won),
    'passed', (select count(distinct job_id) from passed),
    'month_won', (select count(*) from won where at >= date_trunc('month', now())),
    'month_cents', (select coalesce(sum(cents), 0) from won where at >= date_trunc('month', now())),
    'locked_best', (select count(*) from locked),
    'locked_cents', (select coalesce(sum(cents), 0) from locked),
    'kinds', coalesce((select jsonb_agg(to_jsonb(k) order by k.earned desc, k.quoted desc, k.sent desc) from kinds k), '[]'::jsonb),
    'weeks', (select jsonb_agg(jsonb_build_object('week', wk, 'quoted', quoted, 'won', won, 'earned', earned) order by wk) from weeks),
    'level', public.level_stats(w.id),
    'top_status', w.top_status,
    'levels_auto', coalesce((select value from settings where key = 'levels_auto'), 'off') = 'on'
  ) into v;
  return v;
end $function$;

grant execute on function public.trade_results(integer) to authenticated;

-- Best quality is for Premium tradies: the console's step 1. Sending for checking needs Premium on.
create or replace function public.top_apply()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare w workers;
begin
  select * into w from workers where id = auth.uid();
  if not found or not public.is_tradie(w.id) then raise exception 'Set up your business first'; end if;
  if w.top_status not in ('none','declined') then raise exception 'Already sent'; end if;
  if not public.is_premium(w.id) then raise exception 'Go Premium first'; end if;
  if exists (select 1 from jsonb_array_elements(public.top_checks_of(w.id)) c where not coalesce((c->>'ok')::boolean, false)) then
    raise exception 'Finish every check first'; end if;
  update workers set top_status = 'applied', top_applied_at = now(), top_reason = null where id = w.id;
end $function$;
