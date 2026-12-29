-- Weekly update email (29 Dec, Grant: "an email to send out to everybody so that they get the latest updates, a weekly
-- update, and that they're following our social media pages"). Admin writes the week's news in Settings; every Monday
-- 9am Brisbane it goes to everyone who hasn't turned it off. Each email has a one-tap unsubscribe.

alter table profiles add column if not exists email_token uuid not null default gen_random_uuid();
create unique index if not exists profiles_email_token on profiles(email_token);

insert into settings(key, value) values
  ('weekly_update_on', 'false'), ('weekly_update_title', ''), ('weekly_update_text', ''), ('weekly_update_sent', ''),
  ('social_facebook', ''), ('social_instagram', ''), ('social_tiktok', '')
on conflict (key) do nothing;

-- Alerts settings keep the weekly email choice (on unless they turn it off).
create or replace function public.set_alert_prefs(p jsonb) returns void language sql security definer set search_path = public as $$
  update profiles set alert_prefs = jsonb_build_object(
    'jobs', coalesce((p->>'jobs')::boolean, true), 'messages', coalesce((p->>'messages')::boolean, true),
    'offers', coalesce((p->>'offers')::boolean, false), 'weekly', coalesce((p->>'weekly')::boolean, true))
  where id = auth.uid()
$$;

-- The unsubscribe link in the email: works without signing in.
create or replace function public.email_unsubscribe(p_token uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update profiles set alert_prefs = coalesce(alert_prefs, '{}'::jsonb) || '{"weekly": false}' where email_token = p_token;
  return found;
end $$;
grant execute on function public.email_unsubscribe(uuid) to anon, authenticated;

-- What one weekly email carries.
create or replace function public.weekly_data(p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'first', split_part(coalesce(p.full_name, ''), ' ', 1),
    'token', p.email_token,
    'title', public.setting_text('weekly_update_title'),
    'items', coalesce((select jsonb_agg(l) from unnest(string_to_array(public.setting_text('weekly_update_text'), E'\n')) l where btrim(l) <> ''), '[]'),
    'facebook', public.setting_text('social_facebook'), 'instagram', public.setting_text('social_instagram'), 'tiktok', public.setting_text('social_tiktok'))
  from profiles p where p.id = p_user
$$;

-- Admin: send this week's email to yourself first, to see it.
create or replace function public.admin_weekly_preview() returns text language plpgsql security definer set search_path = public as $$
declare em text;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  em := public.email_of(auth.uid());
  if em is null then raise exception 'Your account has no email'; end if;
  insert into email_queue(to_email, kind, data) values (em, 'weekly_update', public.weekly_data(auth.uid()));
  return em;
end $$;
grant execute on function public.admin_weekly_preview() to authenticated;

-- Monday's send: only when it's switched on, there's news written, and this news hasn't gone out already.
create or replace function public.weekly_update_run() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; sig text := md5(public.setting_text('weekly_update_title') || public.setting_text('weekly_update_text')); r record; em text;
begin
  if public.setting_text('weekly_update_on') <> 'true' or btrim(public.setting_text('weekly_update_text')) = '' then return 0; end if;
  if public.setting_text('weekly_update_sent') = sig then return 0; end if;
  update settings set value = sig where key = 'weekly_update_sent';
  for r in select id from profiles_real where coalesce((alert_prefs->>'weekly')::boolean, true) loop
    em := public.email_of(r.id);
    continue when em is null;
    insert into email_queue(to_email, kind, data) values (em, 'weekly_update', public.weekly_data(r.id));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.weekly_update_run() from public, anon, authenticated;

select cron.unschedule('weekly-update') where exists (select 1 from cron.job where jobname = 'weekly-update');
select cron.schedule('weekly-update', '0 23 * * 0', 'select public.weekly_update_run()');
