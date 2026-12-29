-- 29 Dec: the "Get Mahi Man for Business" emails held for Grant go out once the Business app is live on iPhone,
-- with the App Store link added, so tradies get both store badges. store-watch finds it within 30 minutes of release,
-- and send-email sends within 15 minutes after that.
do $$
declare f text := pg_get_functiondef('public.store_release_seen(text,text,text,timestamptz,text,text)'::regprocedure);
  anchor text := $a$insert into settings(key, value) values ('biz_app_store_url', p_url) on conflict (key) do update set value = excluded.value;$a$;
begin
  if position('biz_app emails held' in f) > 0 then return; end if;
  if position(anchor in f) = 0 then raise exception 'anchor not found'; end if;
  f := replace(f, anchor, anchor || $b$
        -- The biz_app emails held until now (tries 99) get the App Store link and go back in the queue.
        update email_queue set data = data || jsonb_build_object('ios', p_url), tries = 0, sent_at = null, result = 'Released: on iPhone'
        where kind = 'biz_app' and tries = 99 and sent_at is null; -- biz_app emails held$b$);
  execute f;
end $$;
