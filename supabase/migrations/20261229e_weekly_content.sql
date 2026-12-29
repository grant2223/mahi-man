insert into settings(key, value) values ('weekly_update_text_work', '') on conflict (key) do nothing;

-- The weekly email's own content for each side (Grant, 29 Dec).
-- People getting help: ideas. New people near them to book (photo, first name and initial, what they do, rating),
-- and the newest local offer. Workers: how to get the most from Mahi Man, from their own profile: hours, Plus,
-- skills, insurance, cards, and what they bring. What still needs doing comes first.
create or replace function public.weekly_data(p_user uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $$
  with me as (select p.*, exists (select 1 from workers w where w.id = p.id) is_w from profiles p where p.id = p_user),
  store as (select 'https://srcbzszaiorjztprleux.supabase.co/storage/v1/object/public/' u)
  select jsonb_build_object(
    'first', initcap(split_part(coalesce(me.full_name, ''), ' ', 1)),
    'token', me.email_token,
    'side', case when me.is_w then 'work' else 'help' end,
    'title', public.setting_text('weekly_update_title'),
    'title_work', public.setting_text('weekly_update_title_work'),
    'items', coalesce((select jsonb_agg(l) from unnest(string_to_array(public.setting_text(case when me.is_w then 'weekly_update_text_work' else 'weekly_update_text' end), E'\n')) l where btrim(l) <> ''), '[]'),
    'facebook', public.setting_text('social_facebook'), 'instagram', public.setting_text('social_instagram'), 'tiktok', public.setting_text('social_tiktok'),
    -- New people to book: approved, real, with a face and at least one skill; near the person first, newest first.
    'spotlight', case when me.is_w then '[]'::jsonb else coalesce((select jsonb_agg(x.j) from (
        select jsonb_build_object(
          'name', trim(split_part(p.full_name, ' ', 1) || ' ' || left(coalesce(nullif(p.last_name, ''), split_part(p.full_name, ' ', 2)), 1) || '.'),
          'photo', (select u from store) || 'avatars/' || p.photo_path,
          'does', (select string_agg(s.name, ', ' order by s.sort) from (select s.name, s.sort from worker_skills ws join skills s on s.id = ws.skill_id
                    where ws.worker_id = w.id and s.kind = 'skill' order by s.sort limit 2) s),
          'suburb', (select name from suburbs where id = w.base_suburb_id),
          'rating', (select round(avg(r.rating)::numeric, 1) from reviews r where r.to_id = w.id),
          'reviews', (select count(*) from reviews r where r.to_id = w.id)) j
        from workers w join profiles_real p on p.id = w.id
        where w.approved and not coalesce(w.suspended, false) and p.photo_path is not null and p.id <> me.id
          and exists (select 1 from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = w.id and s.kind = 'skill')
        order by ((select area_id from suburbs where id = w.base_suburb_id) is not distinct from me.area_id) desc, w.created_at desc
        limit 2) x), '[]'::jsonb) end,
    -- The newest local offer (Plus members use them; everyone sees what Plus brings).
    'offer', case when me.is_w then null else (select jsonb_build_object('business', o->>'business', 'title', o->>'title', 'suburb', o->>'suburb',
        'photo', case when o->>'photo' is not null then (select u from store) || 'brand/' || (o->>'photo') end, 'plus', public.is_plus(me.id))
      from (select public.partner_json(pt) o, pt.live_at, s.area_id from partners pt join suburbs s on s.id = pt.suburb_id where public.partner_showing(pt)) z
      order by (z.area_id is not distinct from me.area_id) desc, z.live_at desc nulls last limit 1) end,
    -- A worker's basics, from their own profile.
    'basics', case when not me.is_w then null else jsonb_build_object(
      'hours', exists (select 1 from worker_hour_days d where d.worker_id = me.id) or exists (select 1 from worker_hours h where h.worker_id = me.id and coalesce(array_length(h.days, 1), 0) > 0),
      'plus', public.is_plus(me.id),
      'skills', (select count(*) from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = me.id and s.kind = 'skill'),
      'gear', coalesce((select jsonb_agg(g.name) from (select s.name from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = me.id and s.kind = 'gear' order by s.sort limit 4) g), '[]'),
      'insured', exists (select 1 from worker_credentials c join credential_types t on t.id = c.credential_type_id
                   where c.worker_id = me.id and t.name ilike 'Public liability%' and c.status = 'verified' and (c.expiry is null or c.expiry >= current_date)),
      'cards', coalesce((select jsonb_agg(distinct t.short) from worker_credentials c join credential_types t on t.id = c.credential_type_id
                   where c.worker_id = me.id and t.name not ilike 'Public liability%' and c.status = 'verified' and (c.expiry is null or c.expiry >= current_date)), '[]')) end)
  from me
$$;
revoke all on function public.weekly_data(uuid) from public, anon, authenticated;

-- Sends once there is news for either side; either side's news changing counts as new.
create or replace function public.weekly_update_run()
 returns integer language plpgsql security definer set search_path to 'public'
as $$
declare n int := 0; r record; em text;
  sig text := md5(public.setting_text('weekly_update_title') || public.setting_text('weekly_update_title_work') || public.setting_text('weekly_update_text') || public.setting_text('weekly_update_text_work'));
begin
  if public.setting_text('weekly_update_on') <> 'true'
     or btrim(public.setting_text('weekly_update_text') || public.setting_text('weekly_update_text_work')) = '' then return 0; end if;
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
