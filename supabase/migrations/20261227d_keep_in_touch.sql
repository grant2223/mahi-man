-- Keep in touch (Grant, 27 Dec 2026): regular messages so people know what's going on and we don't lose them.
-- Runs every morning at 9 am Brisbane. One message per person at most every 3 days, the most important first:
--   1. setup:    workers who can't work yet are told the one thing they're missing.
--                Day 1, then every 3 days for the first three, then weekly, six in all.
--   2. online:   workers who are set up but haven't been online for 3 days. At most weekly.
--   3. feedback: everyone with an account 14 days or older, every 30 days: tell us what to do better.
-- Each goes as a push, or an email when they have no phone app (notify's 'email').
-- It starts once the 1.0.7 setup reminder has gone (settings 'setup_reminders_sent').

create table if not exists public.keep_in_touch_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text,
  sent_at timestamptz not null default now()
);
create index if not exists keep_in_touch_log_user on public.keep_in_touch_log(user_id, sent_at desc);
alter table public.keep_in_touch_log enable row level security;

create or replace function public.keep_in_touch(p_send boolean default false)
returns table(user_id uuid, kind text, title text, body text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r record; k text; t text; b text; u text; n int; last_k timestamptz;
begin
  if p_send and not exists (select 1 from settings where key = 'setup_reminders_sent') then return; end if;
  for r in
    select p.id, p.created_at, p.is_worker, coalesce(trim(p.first_name), '') <> '' as named, p.photo_path is not null as photo,
           coalesce(p.id_status, 'none') as ids, w.approved, w.online, w.base_suburb_id is not null as area,
           exists (select 1 from worker_job_types x where x.worker_id = p.id) as skills,
           (select max(coalesce(l.ended_at, now())) from worker_online_log l where l.worker_id = p.id) as last_online
    from profiles p left join workers w on w.id = p.id
    where not coalesce(p.is_test, false) and not coalesce(p.is_admin, false) and not coalesce(p.suspended, false)
      and not coalesce(w.suspended, false)
      and not exists (select 1 from keep_in_touch_log g where g.user_id = p.id and g.sent_at > now() - interval '3 days')
  loop
    k := null;
    -- 1. Finish setting up
    if r.is_worker and not coalesce(r.approved, false) and r.created_at < now() - interval '1 day' then
      select count(*), max(sent_at) into n, last_k from keep_in_touch_log g where g.user_id = r.id and g.kind = 'setup';
      if n < 6 and (last_k is null or last_k < now() - case when n < 3 then interval '3 days' else interval '7 days' end) then
        k := 'setup'; u := '/work';
        if not r.named or not r.photo then
          t := 'Add your photo to start getting jobs';
          b := 'Customers see your face before they pick you. It takes a minute.';
        elsif r.ids = 'retake' then
          t := 'Retake your ID photo';
          b := 'We couldn''t read the last one. Take it again and you can start getting jobs.';
        elsif r.ids = 'none' then
          t := 'Check your ID to start getting jobs';
          b := 'It takes two minutes. Once it''s checked you can go online and take jobs.';
        elsif r.ids = 'verified' and (not r.area or not r.skills) then
          t := 'Pick the jobs you do';
          b := 'Choose your area and the jobs you do, and you''re ready to go online.';
        else
          k := null; -- ID being checked or not approved: that's on us, not them
        end if;
      end if;
    end if;
    -- 2. Go online
    if k is null and r.is_worker and coalesce(r.approved, false) and not coalesce(r.online, false)
       and coalesce(r.last_online, r.created_at) < now() - interval '3 days'
       and not exists (select 1 from keep_in_touch_log g where g.user_id = r.id and g.kind = 'online' and g.sent_at > now() - interval '7 days') then
      k := 'online'; u := '/work';
      t := 'Free this week? Go online';
      b := 'Customers can only pick you when you''re online. Turn it on whenever you''re free to work.';
    end if;
    -- 3. Feedback
    if k is null and r.named and r.created_at < now() - interval '14 days'
       and not exists (select 1 from keep_in_touch_log g where g.user_id = r.id and g.kind = 'feedback' and g.sent_at > now() - interval '30 days') then
      k := 'feedback'; u := '/support';
      t := 'How''s Mahi Man going?';
      b := 'Tell us one thing we could do better. We read every message and build what you ask for.';
    end if;
    continue when k is null;
    user_id := r.id; kind := k; title := t; body := b;
    if p_send then
      perform public.notify(r.id, t, b, u, null, jsonb_build_object('email', case k when 'feedback' then 'Your say' else 'Finish setting up' end));
      insert into keep_in_touch_log(user_id, kind, title) values (r.id, k, t);
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.keep_in_touch(boolean) from public, anon, authenticated;

-- The one-off 1.0.7 reminder counts as the first setup message.
create or replace function public.send_setup_reminders(p_send boolean default false)
returns table(user_id uuid, title text, body text, email text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r record; t text; b text;
begin
  for r in
    select p.id, coalesce(trim(p.first_name), '') <> '' as named, p.photo_path is not null as photo, p.id_status
    from profiles p join workers w on w.id = p.id
    where p.is_worker and not coalesce(p.is_test, false) and not coalesce(p.is_admin, false)
      and not coalesce(p.suspended, false) and not coalesce(w.suspended, false)
      and (coalesce(trim(p.first_name), '') = '' or p.photo_path is null or coalesce(p.id_status, 'none') in ('none', 'retake'))
  loop
    if not r.named or not r.photo then
      t := 'Add your photo to start getting jobs';
      b := case when coalesce(r.id_status, 'none') = 'verified' then 'Customers see your face before they pick you. It takes a minute.'
           else 'Add your name and photo, then check your ID. Customers see your face before they pick you.' end;
    elsif r.id_status = 'retake' then
      t := 'Retake your ID photo';
      b := 'We couldn''t read the last one. Take it again and you can start getting jobs.';
    else
      t := 'Check your ID to start getting jobs';
      b := 'It takes two minutes. Once it''s checked you can go online and take jobs.';
    end if;
    user_id := r.id; title := t; body := b; email := public.email_of(r.id);
    if p_send then
      perform public.notify(r.id, t, b, '/work', null, '{}'::jsonb);
      if email is not null then
        insert into email_queue(to_email, kind, data) values (email, 'alert',
          jsonb_build_object('eyebrow', 'Finish setting up', 'title', t, 'body', b, 'url', '/work'));
      end if;
      insert into keep_in_touch_log(user_id, kind, title) values (r.id, 'setup', t);
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.send_setup_reminders(boolean) from public, anon, authenticated;

-- 9 am Brisbane is 23:00 UTC.
select cron.schedule('keep-in-touch', '0 23 * * *', 'select count(*) from public.keep_in_touch(true)');
