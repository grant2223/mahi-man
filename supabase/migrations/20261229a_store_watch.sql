-- Store watch (29 Dec, Grant: "when the latest version of an app is on the App Store, make sure everyone gets a
-- notification to update their app"; "if someone is a business or a sole trader, make sure they know to also download
-- Mahi Man for Business").
-- The store-watch edge function looks at the App Store and Google Play every 30 minutes and reports each app's live
-- release here. A new release alerts everyone on that app and platform who isn't on it yet. The first time
-- Mahi Man for Business shows up in a store, its link is saved in Settings and every sole trader and business is told
-- to get it, once each.

-- Each phone says which version and build of the app it runs, so people already up to date aren't told to update.
alter table push_tokens add column if not exists app_version text, add column if not exists app_build int;

create table if not exists store_releases (
  app text not null check (app in ('mahiman', 'business')),
  platform text not null check (platform in ('ios', 'android')),
  version text,
  released_at timestamptz,
  url text,
  notes text,
  seen_at timestamptz not null default now(),
  notified_at timestamptz,
  notified int not null default 0,
  primary key (app, platform)
);
alter table store_releases enable row level security;
drop policy if exists store_releases_admin on store_releases;
create policy store_releases_admin on store_releases for select using (public.is_admin());

-- Who has been told about Mahi Man for Business, so nobody is told twice.
create table if not exists biz_nudges (
  user_id uuid not null references profiles(id) on delete cascade,
  channel text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, channel)
);
alter table biz_nudges enable row level security;

-- A setting's text ("" when it isn't set).
create or replace function public.setting_text(k text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value from settings where key = k), '')
$$;

-- "1.0.10" is after "1.0.9": versions compare number by number.
create or replace function public.version_lt(a text, b text) returns boolean language sql immutable as $$
  select coalesce(string_to_array(regexp_replace(a, '[^0-9.]', '', 'g'), '.')::int[] < string_to_array(regexp_replace(b, '[^0-9.]', '', 'g'), '.')::int[], true)
$$;

-- Sole traders and businesses: workers with an ABN or a trade skill, and business account owners.
create or replace function public.is_trader(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workers w where w.id = p_user and coalesce(w.abn, '') <> '')
      or exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = p_user and k.trade)
      or exists (select 1 from business_accounts b where b.owner_id = p_user)
$$;

-- Tells one sole trader or business to get Mahi Man for Business: an alert on the Mahi Man app they have, and an email.
-- Only once each, only once the business app is in a store, and never someone who already has it.
create or replace function public.biz_nudge(p_user uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare ios text := nullif(public.setting_text('biz_app_store_url'), ''); andr text := nullif(public.setting_text('biz_play_store_url'), '');
  plat text; url text; em text; sent boolean := false;
begin
  if ios is null and andr is null then return false; end if;
  if public.is_test(p_user) and not coalesce((select is_admin from profiles where id = p_user), false) then return false; end if;
  if exists (select 1 from push_tokens where user_id = p_user and app = 'business') then return false; end if;
  if not public.is_trader(p_user) then return false; end if;
  for plat in select distinct platform from push_tokens where user_id = p_user and coalesce(app, 'mahiman') = 'mahiman' loop
    url := case plat when 'ios' then ios when 'android' then andr end;
    continue when url is null;
    insert into biz_nudges(user_id, channel) values (p_user, plat) on conflict do nothing;
    if found then
      perform public.notify(p_user, 'Get Mahi Man for Business',
        'Your trade jobs, leads and quotes now have their own app. Get it free.', url, null,
        jsonb_build_object('kind', 'updates', 'app', 'mahiman', 'platform', plat, 'only', true));
      sent := true;
    end if;
  end loop;
  em := public.email_of(p_user);
  if em is not null then
    insert into biz_nudges(user_id, channel) values (p_user, 'email') on conflict do nothing;
    if found then
      insert into email_queue(to_email, kind, data) values (em, 'biz_app', jsonb_build_object(
        'first', split_part(coalesce((select full_name from profiles where id = p_user), ''), ' ', 1), 'ios', ios, 'android', andr));
      sent := true;
    end if;
  end if;
  return sent;
end $$;

-- Someone who becomes a sole trader later (adds an ABN) is told then.
create or replace function public.biz_nudge_on_abn() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.abn, '') <> '' and coalesce(old.abn, '') = '' then perform public.biz_nudge(new.id); end if;
  return new;
end $$;
drop trigger if exists workers_biz_nudge on workers;
create trigger workers_biz_nudge after update of abn on workers for each row execute function public.biz_nudge_on_abn();

-- The store-watch edge function reports each app's live release here (service role only).
create or replace function public.store_release_seen(p_app text, p_platform text, p_version text, p_released timestamptz, p_url text, p_notes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare old store_releases; n int := 0; r record; name text := case p_app when 'business' then 'Mahi Man Biz' else 'Mahi Man' end;
  store text := case p_platform when 'ios' then 'the App Store' else 'Google Play' end;
begin
  select * into old from store_releases where app = p_app and platform = p_platform;
  if not found then
    insert into store_releases(app, platform, version, released_at, url, notes) values (p_app, p_platform, p_version, p_released, p_url, p_notes);
    -- Mahi Man for Business just arrived in this store: save its link and tell every sole trader and business.
    if p_app = 'business' then
      if p_platform = 'ios' and coalesce(public.setting_text('biz_app_store_url'), '') = '' then
        insert into settings(key, value) values ('biz_app_store_url', p_url) on conflict (key) do update set value = excluded.value;
      elsif p_platform = 'android' and coalesce(public.setting_text('biz_play_store_url'), '') = '' then
        insert into settings(key, value) values ('biz_play_store_url', p_url) on conflict (key) do update set value = excluded.value;
      end if;
      for r in select id from profiles_real where public.is_trader(id) loop
        if public.biz_nudge(r.id) then n := n + 1; end if;
      end loop;
      update store_releases set notified_at = now(), notified = n where app = p_app and platform = p_platform;
      return jsonb_build_object('first', true, 'told', n);
    end if;
    return jsonb_build_object('first', true);
  end if;
  if old.released_at is not distinct from p_released and old.version is not distinct from p_version then
    update store_releases set seen_at = now() where app = p_app and platform = p_platform;
    return jsonb_build_object('same', true);
  end if;
  update store_releases set version = p_version, released_at = p_released, url = p_url, notes = p_notes, seen_at = now()
  where app = p_app and platform = p_platform;
  -- A new release: everyone on this app and platform who isn't on it yet. On iPhone the version says who is behind;
  -- on Android every release is 1.0.x with a new build, so it's everyone except phones already reporting the newest
  -- build since the release went live.
  for r in
    select distinct t.user_id from push_tokens t
    where coalesce(t.app, 'mahiman') = p_app and t.platform = p_platform
      and (not public.is_test(t.user_id) or coalesce((select is_admin from profiles where id = t.user_id), false))
      and not (p_platform = 'ios' and t.app_version is not null and p_version is not null and not public.version_lt(t.app_version, p_version))
      and not (t.app_build is not null and t.updated_at > p_released
               and t.app_build >= (select max(x.app_build) from push_tokens x where coalesce(x.app, 'mahiman') = p_app and x.platform = p_platform))
  loop
    perform public.notify(r.user_id, 'Update ' || name, 'A new version of ' || name || ' is ready in ' || store || '. Update to get the latest.', p_url, null,
      jsonb_build_object('kind', 'updates', 'app', p_app, 'platform', p_platform, 'only', true));
    n := n + 1;
  end loop;
  update store_releases set notified_at = now(), notified = n where app = p_app and platform = p_platform;
  return jsonb_build_object('new', true, 'told', n);
end $$;

revoke all on function public.store_release_seen(text, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.biz_nudge(uuid) from public, anon, authenticated;
revoke all on function public.is_trader(uuid) from public, anon;

-- Every 30 minutes.
select cron.unschedule('store-watch') where exists (select 1 from cron.job where jobname = 'store-watch');
select cron.schedule('store-watch', '*/30 * * * *',
  $$select net.http_post(url := 'https://srcbzszaiorjztprleux.supabase.co/functions/v1/store-watch', body := '{}'::jsonb, headers := '{"content-type":"application/json"}'::jsonb)$$);
