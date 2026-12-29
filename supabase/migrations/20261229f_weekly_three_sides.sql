-- Weekly email, three sides (29 Dec): people getting help, workers, and tradies (sole traders and businesses, who use
-- Mahi Man for Business). Each email shows how Mahi Man is growing (real figures, only ones worth showing) and asks them
-- to help spread the word, with their own card link when they have one.
insert into settings(key, value) values ('weekly_update_title_biz', ''), ('weekly_update_text_biz', '') on conflict (key) do nothing;

create or replace function public.weekly_data(p_user uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  with me as (select p.*, exists (select 1 from workers w where w.id = p.id) is_w, public.is_trader(p.id) is_t from profiles p where p.id = p_user),
  side as (select case when is_t then 'biz' when is_w then 'work' else 'help' end s from me),
  store as (select 'https://srcbzszaiorjztprleux.supabase.co/storage/v1/object/public/' u),
  creds as (select t.name, t.short from worker_credentials c join credential_types t on t.id = c.credential_type_id, me
            where c.worker_id = me.id and c.status = 'verified' and (c.expiry is null or c.expiry >= current_date))
  select jsonb_build_object(
    'first', initcap(split_part(coalesce(me.full_name, ''), ' ', 1)),
    'token', me.email_token,
    'side', side.s,
    'title', public.setting_text('weekly_update_title'),
    'title_work', public.setting_text('weekly_update_title_work'),
    'title_biz', public.setting_text('weekly_update_title_biz'),
    'items', coalesce((select jsonb_agg(l) from unnest(string_to_array(public.setting_text(case side.s when 'biz' then 'weekly_update_text_biz' when 'work' then 'weekly_update_text_work' else 'weekly_update_text' end), E'\n')) l where btrim(l) <> ''), '[]'),
    'facebook', public.setting_text('social_facebook'), 'instagram', public.setting_text('social_instagram'), 'tiktok', public.setting_text('social_tiktok'),
    -- How Mahi Man is growing, across real accounts.
    'grow', jsonb_build_object(
      'joined', (select count(*) from profiles_real where created_at > now() - interval '30 days'),
      'ready', (select count(*) from workers w join profiles_real p on p.id = w.id where w.approved and not coalesce(w.suspended, false)),
      'online', (select count(*) from workers w join profiles_real p on p.id = w.id where w.online and w.approved and not coalesce(w.suspended, false)),
      'jobs', (select count(*) from jobs j join profiles_real p on p.id = j.customer_id where j.created_at > now() - interval '7 days'),
      'trade_jobs', (select count(*) from jobs j join profiles_real p on p.id = j.customer_id where j.created_at > now() - interval '30 days' and coalesce(j.trade, false))),
    -- Their own card, once they're approved and have made it.
    'card', case when me.share_slug is not null and exists (select 1 from workers w where w.id = me.id and w.approved) then 'https://mahiman.app/w/' || me.share_slug end,
    'biz_ios', nullif(public.setting_text('biz_app_store_url'), ''), 'biz_android', nullif(public.setting_text('biz_play_store_url'), ''),
    'spotlight', case when side.s <> 'help' then '[]'::jsonb else coalesce((select jsonb_agg(x.j) from (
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
    'offer', case when side.s <> 'help' then null else (select jsonb_build_object('business', o->>'business', 'title', o->>'title', 'suburb', o->>'suburb',
        'photo', case when o->>'photo' is not null then (select u from store) || 'brand/' || (o->>'photo') end, 'plus', public.is_plus(me.id))
      from (select public.partner_json(pt) o, pt.live_at, s.area_id from partners pt join suburbs s on s.id = pt.suburb_id where public.partner_showing(pt)) z
      order by (z.area_id is not distinct from me.area_id) desc, z.live_at desc nulls last limit 1) end,
    'basics', case when side.s = 'help' then null else jsonb_build_object(
      'hours', exists (select 1 from worker_hour_days d where d.worker_id = me.id) or exists (select 1 from worker_hours h where h.worker_id = me.id and coalesce(array_length(h.days, 1), 0) > 0),
      'plus', public.is_plus(me.id),
      'skills', (select count(*) from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = me.id and s.kind = 'skill'),
      'trades', (select count(*) from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = me.id and s.trade),
      'gear', coalesce((select jsonb_agg(g.name) from (select s.name from worker_skills ws join skills s on s.id = ws.skill_id where ws.worker_id = me.id and s.kind = 'gear' order by s.sort limit 4) g), '[]'),
      'insured', exists (select 1 from creds where name ilike 'Public liability%'),
      'cards', coalesce((select jsonb_agg(distinct short) from creds where name not ilike 'Public liability%'), '[]'),
      'licences', coalesce((select jsonb_agg(distinct short) from creds where name ilike '%licence%' and name not ilike 'Driver licence%'), '[]'),
      'abn', exists (select 1 from workers w where w.id = me.id and coalesce(w.abn, '') <> ''),
      'biz_app', exists (select 1 from push_tokens t where t.user_id = me.id and t.app = 'business')) end)
  from me, side
$function$;

create or replace function public.weekly_update_run() returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare n int := 0; r record; em text;
  sig text := md5(public.setting_text('weekly_update_title') || public.setting_text('weekly_update_title_work') || public.setting_text('weekly_update_title_biz')
    || public.setting_text('weekly_update_text') || public.setting_text('weekly_update_text_work') || public.setting_text('weekly_update_text_biz'));
begin
  if public.setting_text('weekly_update_on') <> 'true'
     or btrim(public.setting_text('weekly_update_text') || public.setting_text('weekly_update_text_work') || public.setting_text('weekly_update_text_biz')) = '' then return 0; end if;
  if public.setting_text('weekly_update_sent') = sig then return 0; end if;
  update settings set value = sig where key = 'weekly_update_sent';
  for r in select id from profiles_real where coalesce((alert_prefs->>'weekly')::boolean, true) loop
    em := public.email_of(r.id);
    continue when em is null;
    insert into email_queue(to_email, kind, data) values (em, 'weekly_update', public.weekly_data(r.id));
    n := n + 1;
  end loop;
  return n;
end $function$;

revoke all on function public.weekly_data(uuid) from public, anon, authenticated;
revoke all on function public.weekly_update_run() from public, anon, authenticated;

-- Plus and Premium on every email: who already has it, and the figures for the pitch.
do $$ declare f text; begin
  f := pg_get_functiondef('public.weekly_data(uuid)'::regprocedure);
  if position('plus_from' in f) = 0 then
    f := replace(f, E'  from me, side\n', E'  || jsonb_build_object(''plus'', public.is_plus(me.id), ''premium'', public.is_premium(me.id),\n    ''plus_from'', public.setting_text(''plus_from_cents''), ''plus_year'', public.setting_text(''plus_year_cents''), ''plus_on'', public.setting_text(''plus_rule_on''),\n    ''premium_month'', public.setting_text(''premium_month_cents''), ''premium_over'', public.setting_text(''premium_only_over_cents''))\n  from me, side\n');
    execute f;
  end if;
end $$;
revoke all on function public.weekly_data(uuid) from public, anon, authenticated;

-- The Premium band shows the yearly price, as the Business app does.
do $$ declare f text; begin
  f := pg_get_functiondef('public.weekly_data(uuid)'::regprocedure);
  if position('premium_year' in f) = 0 then
    f := replace(f, $r$'premium_month', public.setting_text('premium_month_cents'),$r$, $r$'premium_month', public.setting_text('premium_month_cents'), 'premium_year', public.setting_text('premium_year_cents'),$r$);
    execute f;
  end if;
end $$;
revoke all on function public.weekly_data(uuid) from public, anon, authenticated;
