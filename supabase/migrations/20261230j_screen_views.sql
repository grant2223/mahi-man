-- Which screens people open (Grant, 30 Dec): so designs come from what workers and customers really use, not guesses.
-- Only the person, the screen's name, which side they were on (worker/customer), the app and the time. Nothing typed, no location.
create table if not exists public.screen_views (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  screen text not null,
  side text,
  app text,
  platform text,
  at timestamptz not null default now()
);
create index if not exists screen_views_at on public.screen_views(at);
create index if not exists screen_views_user on public.screen_views(user_id, at);
alter table public.screen_views enable row level security;
-- No direct reads or writes: the app writes through screen_view(), admins read through admin_screen_usage().
revoke all on public.screen_views from anon, authenticated;

-- A batch of views from the app: [{ "s": "profile/money", "side": "w", "t": "2026-12-30T10:00:00Z" }, ...]. 50 at most.
create or replace function public.screen_view(p_views jsonb, p_app text default null, p_platform text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or jsonb_typeof(p_views) <> 'array' then return; end if;
  insert into screen_views(user_id, screen, side, app, platform, at)
  select auth.uid(), left(v->>'s', 60), nullif(left(v->>'side', 1), ''), left(p_app, 12), left(p_platform, 12),
    least(now(), greatest(now() - interval '1 day', coalesce((v->>'t')::timestamptz, now())))
  from (select v from jsonb_array_elements(p_views) v limit 50) x
  where coalesce(v->>'s', '') ~ '^[a-z0-9/_-]{1,60}$';
end $$;
revoke all on function public.screen_view(jsonb, text, text) from public, anon;
grant execute on function public.screen_view(jsonb, text, text) to authenticated;

-- Admin: each screen, how many times it was opened and by how many people, workers and customers apart. Test accounts left out.
create or replace function public.admin_screen_usage(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select coalesce(jsonb_agg(x order by x.views desc), '[]') into r from (
    select v.screen, count(*) views, count(distinct v.user_id) people,
      count(*) filter (where v.side = 'w') worker_views, count(*) filter (where v.side = 'c') customer_views
    from screen_views v join profiles p on p.id = v.user_id
    where v.at >= p_from and v.at < p_to and not coalesce(p.is_test, false) and not coalesce(p.is_admin, false)
    group by v.screen) x;
  return r;
end $$;
revoke all on function public.admin_screen_usage(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_screen_usage(timestamptz, timestamptz) to authenticated;
