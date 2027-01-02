-- Email a group (2 Jan 2027, Grant: "Make it reusable: the Admin 'email a group' capability, with a group picker and a
-- preview"). Admin picks who (the Broadcast filters, plus approved workers only), writes a headline, a few short lines
-- and one button, sees the real email, sends a test to themself, then sends it. Each email is queued in email_queue as
-- kind 'group_email' and drawn by send-email. Test accounts never get one unless the group is "Test accounts only".
-- People who turned off Mahi Man emails (alert_prefs.weekly = false) don't get one either.

create table if not exists public.group_emails (
  id bigserial primary key,
  subject text not null,
  data jsonb not null,
  filters jsonb not null,
  audience text,
  reached int not null default 0,
  sent_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.group_emails enable row level security;

-- Who a group email goes to, with the address it goes to.
create or replace function public.group_email_audience(f jsonb) returns table(id uuid, email text)
language sql stable security definer set search_path = public as $$
  select a, public.email_of(a)
  from public.broadcast_audience(f) a
  join profiles p on p.id = a
  where public.email_of(a) is not null
    and (coalesce(f->>'people', 'everyone') = 'test' or not public.is_test(a))
    and coalesce((p.alert_prefs->>'weekly')::boolean, true)
    and (coalesce((f->>'approved')::boolean, false) = false
         or exists (select 1 from workers w where w.id = a and w.approved and not w.suspended))
$$;
revoke all on function public.group_email_audience(jsonb) from public, anon, authenticated;

create or replace function public.admin_group_email_count(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n int; t int;
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  select count(*) into n from public.group_email_audience(p_filters);
  select count(*) into t from public.broadcast_audience(p_filters);
  return jsonb_build_object('sendable', n, 'left_out', greatest(t - n, 0));
end $$;

create or replace function public.admin_group_email_people(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', g.email, 'photo_path', p.photo_path,
      'is_worker', exists (select 1 from workers w where w.id = p.id)) order by p.full_name)
    from (select * from public.group_email_audience(p_filters) limit 500) g join profiles p on p.id = g.id), '[]'::jsonb);
end $$;

-- What one person's email carries: the admin's words plus their first name and unsubscribe token.
create or replace function public.group_email_data(p_user uuid, p_data jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select p_data || jsonb_build_object('first', split_part(coalesce(p.full_name, ''), ' ', 1), 'token', p.email_token,
    'side', case when exists (select 1 from workers w where w.id = p.id) then 'work' else 'help' end,
    'facebook', public.setting_text('social_facebook'), 'instagram', public.setting_text('social_instagram'), 'tiktok', public.setting_text('social_tiktok'))
  from profiles p where p.id = p_user
$$;
revoke all on function public.group_email_data(uuid, jsonb) from public, anon, authenticated;

-- Send it to yourself first.
create or replace function public.admin_group_email_test(p_subject text, p_data jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare em text := public.email_of(auth.uid());
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_subject), '') = '' or coalesce(btrim(p_data->>'headline'), '') = '' then raise exception 'Add a subject and a headline first.'; end if;
  insert into email_queue(to_email, kind, data)
    values (em, 'group_email', public.group_email_data(auth.uid(), p_data || jsonb_build_object('subject', '[Test] ' || p_subject)));
  return em;
end $$;

create or replace function public.admin_group_email_send(p_subject text, p_data jsonb, p_filters jsonb, p_audience text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_subject), '') = '' or coalesce(btrim(p_data->>'headline'), '') = '' then raise exception 'Add a subject and a headline first.'; end if;
  insert into email_queue(to_email, kind, data)
    select g.email, 'group_email', public.group_email_data(g.id, p_data || jsonb_build_object('subject', p_subject))
    from public.group_email_audience(p_filters) g;
  get diagnostics n = row_count;
  insert into group_emails(subject, data, filters, audience, reached, sent_by) values (p_subject, p_data, p_filters, p_audience, n, auth.uid());
  return n;
end $$;

-- The emails sent so far, newest first.
create or replace function public.admin_group_emails() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'subject', subject, 'audience', audience, 'reached', reached, 'at', created_at, 'data', data) order by id desc)
    from (select * from group_emails order by id desc limit 50) g), '[]'::jsonb);
end $$;

grant execute on function public.admin_group_email_count(jsonb), public.admin_group_email_people(jsonb), public.admin_group_email_test(text, jsonb),
  public.admin_group_email_send(text, jsonb, jsonb, text), public.admin_group_emails() to authenticated;

-- Group emails have their own outbox and sender (send-group-email), so the main send-email function is untouched.
create table if not exists public.group_email_outbox (
  id bigserial primary key,
  group_email_id bigint references public.group_emails(id),
  to_email text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  tries int not null default 0,
  result text
);
alter table public.group_email_outbox enable row level security;

create or replace function public.group_email_kick() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(url := 'https://srcbzszaiorjztprleux.supabase.co/functions/v1/send-group-email', body := '{}'::jsonb, headers := '{"content-type":"application/json"}'::jsonb);
  return null;
end $$;
drop trigger if exists group_email_kick on public.group_email_outbox;
create trigger group_email_kick after insert on public.group_email_outbox for each statement execute function public.group_email_kick();
select cron.schedule('group-email-every-15', '*/15 * * * *',
  $$select net.http_post(url := 'https://srcbzszaiorjztprleux.supabase.co/functions/v1/send-group-email', body := '{}'::jsonb, headers := '{"content-type":"application/json"}'::jsonb)$$);

create or replace function public.admin_group_email_test(p_subject text, p_data jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare em text := public.email_of(auth.uid());
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_subject), '') = '' or coalesce(btrim(p_data->>'headline'), '') = '' then raise exception 'Add a subject and a headline first.'; end if;
  insert into group_email_outbox(to_email, data)
    values (em, public.group_email_data(auth.uid(), p_data || jsonb_build_object('subject', '[Test] ' || p_subject)));
  return em;
end $$;

create or replace function public.admin_group_email_send(p_subject text, p_data jsonb, p_filters jsonb, p_audience text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; gid bigint;
begin
  if not public.staff_can('broadcast') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_subject), '') = '' or coalesce(btrim(p_data->>'headline'), '') = '' then raise exception 'Add a subject and a headline first.'; end if;
  insert into group_emails(subject, data, filters, audience, sent_by) values (p_subject, p_data, p_filters, p_audience, auth.uid()) returning id into gid;
  insert into group_email_outbox(group_email_id, to_email, data)
    select gid, g.email, public.group_email_data(g.id, p_data || jsonb_build_object('subject', p_subject))
    from public.group_email_audience(p_filters) g;
  get diagnostics n = row_count;
  update group_emails set reached = n where id = gid;
  return n;
end $$;

-- Workers by stage: approved, or still setting up (not approved yet), so each gets the right email.
create or replace function public.group_email_audience(f jsonb) returns table(id uuid, email text)
language sql stable security definer set search_path = public as $$
  select a, public.email_of(a)
  from public.broadcast_audience(f) a
  join profiles p on p.id = a
  where public.email_of(a) is not null
    and (coalesce(f->>'people', 'everyone') = 'test' or not public.is_test(a))
    and coalesce((p.alert_prefs->>'weekly')::boolean, true)
    and case coalesce(f->>'stage', case when (f->>'approved')::boolean then 'approved' end, 'any')
          when 'approved' then exists (select 1 from workers w where w.id = a and w.approved and not w.suspended)
          when 'setup' then exists (select 1 from workers w where w.id = a and not w.approved and not w.suspended)
          else true end
$$;
revoke all on function public.group_email_audience(jsonb) from public, anon, authenticated;
