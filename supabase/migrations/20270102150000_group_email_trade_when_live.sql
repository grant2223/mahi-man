-- Email a group: people = 'trade' (sole traders and businesses on Mahi Man for Business), and group emails that wait
-- for an app release (group_email_when_live): sent once that app's iPhone and Android releases after 'after' are both live
-- (store-watch writes store_releases). Applied live via MCP; this file records it.
create or replace function public.is_trade_business(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workers w where w.id = p and (coalesce(w.abn, '') <> '' or coalesce(w.business_name, '') <> ''
    or exists (select 1 from worker_skills ws join skills k on k.id = ws.skill_id where ws.worker_id = w.id and k.trade)))
$$;
do $$
declare d text; a text := $a$when 'workers' then u.is_worker$a$;
begin
  select pg_get_functiondef('public.broadcast_audience(jsonb)'::regprocedure) into d;
  if position('is_trade_business' in d) = 0 then execute replace(d, a, a || $b$ when 'trade' then public.is_trade_business(u.id)$b$); end if;
end $$;
create table if not exists public.group_email_when_live (
  id bigserial primary key, app text not null, after timestamptz not null default now(),
  subject text not null, data jsonb not null, filters jsonb not null, audience text, sent_at timestamptz, reached int
);
alter table public.group_email_when_live enable row level security;
create or replace function public.group_email_release_check() returns trigger language plpgsql security definer set search_path = public as $$
declare q record; gid bigint; n int;
begin
  for q in select * from group_email_when_live where sent_at is null and app = new.app for update skip locked loop
    if (select count(distinct platform) from store_releases r where r.app = q.app and r.released_at > q.after) >= 2 then
      insert into group_emails(subject, data, filters, audience) values (q.subject, q.data, q.filters, q.audience) returning id into gid;
      insert into group_email_outbox(group_email_id, to_email, data)
        select gid, g.email, public.group_email_data(g.id, q.data || jsonb_build_object('subject', q.subject)) from public.group_email_audience(q.filters) g;
      get diagnostics n = row_count;
      update group_emails set reached = n where id = gid;
      update group_email_when_live set sent_at = now(), reached = n where id = q.id;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists group_email_release_check on public.store_releases;
create trigger group_email_release_check after insert or update on public.store_releases for each row execute function public.group_email_release_check();
