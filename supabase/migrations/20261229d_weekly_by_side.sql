-- The weekly email in each person's side colours: workers get the lime Do work email, everyone else the emerald Get help one.
insert into settings(key, value) values ('weekly_update_title_work', '') on conflict (key) do nothing;

create or replace function public.weekly_data(p_user uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'first', split_part(coalesce(p.full_name, ''), ' ', 1),
    'token', p.email_token,
    'side', case when exists (select 1 from workers w where w.id = p.id) then 'work' else 'help' end,
    'title', public.setting_text('weekly_update_title'),
    'title_work', public.setting_text('weekly_update_title_work'),
    'items', coalesce((select jsonb_agg(l) from unnest(string_to_array(public.setting_text('weekly_update_text'), E'\n')) l where btrim(l) <> ''), '[]'),
    'facebook', public.setting_text('social_facebook'), 'instagram', public.setting_text('social_instagram'), 'tiktok', public.setting_text('social_tiktok'))
  from profiles p where p.id = p_user
$$;

-- The worker headline counts toward "the same news never sends twice".
create or replace function public.weekly_update_run()
 returns integer language plpgsql security definer set search_path to 'public'
as $$
declare n int := 0; r record; em text;
  sig text := md5(public.setting_text('weekly_update_title') || public.setting_text('weekly_update_title_work') || public.setting_text('weekly_update_text'));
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
revoke all on function public.weekly_data(uuid) from public, anon, authenticated;
