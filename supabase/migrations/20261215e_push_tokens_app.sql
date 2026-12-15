-- Two apps, one backend (docs/two-apps.md): every phone token says which app it belongs to,
-- so send-push can route alerts and use the right Apple topic and Android package.
-- 'mahiman' = Mahi Man (com.mahiman.app), 'business' = Mahi Man for Business (com.mahiman.business).
alter table public.push_tokens
  add column if not exists app text not null default 'mahiman'
  constraint push_tokens_app_check check (app in ('mahiman', 'business'));

create index if not exists push_tokens_user_app_idx on public.push_tokens (user_id, app);

-- Admin: which app or apps each person uses, and when each app last checked in.
create or replace function public.admin_user_apps()
returns table (id uuid, app text, platforms text, last_seen timestamptz)
language sql stable security definer set search_path to 'public'
as $$
  select t.user_id, t.app, string_agg(distinct t.platform, ',' order by t.platform), max(t.updated_at)
  from push_tokens t
  where public.staff_can('people')
  group by t.user_id, t.app
$$;
revoke all on function public.admin_user_apps() from public, anon;
grant execute on function public.admin_user_apps() to authenticated;

-- Store pages for Mahi Man for Business, edited in Admin > Settings (empty until the apps are live).
insert into public.settings(key, value) values ('biz_app_store_url', ''), ('biz_play_store_url', '')
on conflict (key) do nothing;
