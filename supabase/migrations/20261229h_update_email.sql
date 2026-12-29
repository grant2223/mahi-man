-- 29 Dec: a new version in the store sends an email as well as the alert, in the weekly email's look for their side
-- (customers emerald, workers lime, Mahi Man for Business dark) with Update now and their Plus or Premium band.
-- One email per person per app and version. People with no phone registered (alerts never turned on) are emailed too,
-- once the version is in both stores, with the mahiman.app/get link that opens the right store on their phone.

create or replace function public.queue_update_email(p_user uuid, p_app text, p_version text, p_url text, p_store text)
returns boolean language plpgsql security definer set search_path = public as $$
declare em text := public.email_of(p_user); d jsonb;
begin
  if em is null or p_version is null then return false; end if;
  if exists (select 1 from email_queue where kind = 'app_update' and to_email = em
             and data->'update'->>'app' = p_app and data->'update'->>'version' = p_version) then return false; end if;
  d := public.weekly_data(p_user) - 'items' - 'spotlight' - 'offer' - 'basics' - 'grow' - 'title' - 'title_work' - 'title_biz' - 'card';
  d := d || jsonb_build_object('side', case when p_app = 'business' then 'biz'
                                            when exists (select 1 from workers where id = p_user) then 'work' else 'help' end,
                               'update', jsonb_build_object('app', p_app, 'version', p_version, 'url', p_url, 'store', p_store));
  insert into email_queue(to_email, kind, data) values (em, 'app_update', d);
  return true;
end $$;
revoke all on function public.queue_update_email(uuid, text, text, text, text) from public, anon, authenticated;

do $$
declare f text := pg_get_functiondef('public.store_release_seen(text,text,text,timestamptz,text,text)'::regprocedure);
  a1 text := $a$      jsonb_build_object('kind', 'updates', 'app', p_app, 'platform', p_platform, 'only', true));
    n := n + 1;
  end loop;$a$;
begin
  if position('queue_update_email' in f) > 0 then return; end if;
  if position(a1 in f) = 0 then raise exception 'loop anchor not found'; end if;
  f := replace(f, a1, $b$      jsonb_build_object('kind', 'updates', 'app', p_app, 'platform', p_platform, 'only', true));
    perform public.queue_update_email(r.user_id, p_app, p_version, p_url, store);
    n := n + 1;
  end loop;
  -- Mahi Man people with no phone registered: an email once this version is in both stores.
  if p_app = 'mahiman' and exists (select 1 from store_releases x where x.app = 'mahiman' and x.platform <> p_platform and x.version = p_version) then
    for r in select p.id as user_id from profiles_real p join auth.users u on u.id = p.id
      where u.last_sign_in_at > now() - interval '120 days'
        and not exists (select 1 from push_tokens t where t.user_id = p.id and coalesce(t.app, 'mahiman') = 'mahiman')
    loop
      if public.queue_update_email(r.user_id, 'mahiman', p_version, 'https://mahiman.app/get', 'the App Store and Google Play') then n := n + 1; end if;
    end loop;
  end if;$b$);
  -- The business app's name, as people see it.
  f := replace(f, $c$'Mahi Man Biz'$c$, $c$'Mahi Man for Business'$c$);
  execute f;
end $$;
