-- 29 Dec: update emails say what is new. Each version has its own notes for each side (help = customers, work =
-- workers, biz = Mahi Man for Business): up to four features, each with a picture of that screen, plus the fixes.
-- An update email for a version with no notes yet waits (tries 99), and goes out by itself once its notes are added.

create table if not exists public.release_notes (
  app text not null,             -- mahiman or business
  version text not null,
  side text not null check (side in ('help', 'work', 'biz')),
  items jsonb not null default '[]',   -- [{t: title, s: one line, img: path under the site, e.g. email/new/live-map.jpg}]
  fixes jsonb not null default '[]',   -- ["one short line", ...]
  primary key (app, version, side)
);
alter table public.release_notes enable row level security;

create or replace function public.queue_update_email(p_user uuid, p_app text, p_version text, p_url text, p_store text)
returns boolean language plpgsql security definer set search_path = public as $$
declare em text := public.email_of(p_user); d jsonb; s text; n jsonb;
begin
  if em is null or p_version is null then return false; end if;
  if exists (select 1 from email_queue where kind = 'app_update' and to_email = em
             and data->'update'->>'app' = p_app and data->'update'->>'version' = p_version) then return false; end if;
  s := case when p_app = 'business' then 'biz' when exists (select 1 from workers where id = p_user) then 'work' else 'help' end;
  select jsonb_build_object('items', items, 'fixes', fixes) into n from release_notes
   where app = p_app and version = p_version and side = s;
  d := public.weekly_data(p_user) - 'items' - 'spotlight' - 'offer' - 'basics' - 'grow' - 'title' - 'title_work' - 'title_biz' - 'card';
  d := d || jsonb_build_object('side', s,
                               'update', jsonb_build_object('app', p_app, 'version', p_version, 'url', p_url, 'store', p_store, 'notes', n));
  if n is null then
    insert into email_queue(to_email, kind, data, tries, result) values (em, 'app_update', d, 99, 'Waiting for release notes');
  else
    insert into email_queue(to_email, kind, data) values (em, 'app_update', d);
  end if;
  return true;
end $$;
revoke all on function public.queue_update_email(uuid, text, text, text, text) from public, anon, authenticated;

-- Notes added (or changed) for a version: the emails waiting for them get them and go out.
create or replace function public.release_notes_send() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update email_queue
     set data = jsonb_set(data, '{update,notes}', jsonb_build_object('items', new.items, 'fixes', new.fixes)),
         tries = 0, result = 'Release notes added'
   where kind = 'app_update' and sent_at is null and tries = 99
     and data->'update'->>'app' = new.app and data->'update'->>'version' = new.version and data->>'side' = new.side;
  return new;
end $$;
drop trigger if exists release_notes_send on public.release_notes;
create trigger release_notes_send after insert or update on public.release_notes for each row execute function public.release_notes_send();

-- Mahi Man 1.0.9. iPhone people are coming from 1.0.7, so this covers 1.0.8 too.
insert into public.release_notes (app, version, side, items, fixes) values
('mahiman', '1.0.9', 'help',
 '[{"t":"Follow your worker on the map","s":"See them on the way to you, and on pickups, from the pickup to your door.","img":"email/new/live-map.jpg"},
   {"t":"Book a team","s":"Need more hands? Plus members can ask for up to 10 people and pick each one.","img":"email/new/team-pick.jpg"},
   {"t":"Always know where your job is at","s":"One card shows what is done and what is next, from booked to paid.","img":"email/new/card-help.jpg"},
   {"t":"Messages, redone","s":"Send photos, videos and voice notes to the person doing your job.","img":"email/new/messages.jpg"}]',
 '["Jobs show in Get help every time","Back works on a booked job","Long names and prices no longer get cut off"]'),
('mahiman', '1.0.9', 'work',
 '[{"t":"Pickup and delivery jobs","s":"Pick it up, drop it off, a photo at each end. More jobs to take.","img":"email/new/deliver.jpg"},
   {"t":"Team jobs","s":"Work bigger jobs with other people. See who you are with and what you earn.","img":"email/new/team-work.jpg"},
   {"t":"One card for every job","s":"What is done and what is next, from booked to paid.","img":"email/new/card-work.jpg"},
   {"t":"Messages, redone","s":"Quick replies like I''m on my way, photos and voice notes.","img":"email/new/messages.jpg"}]',
 '["Back works on a booked job","You left shows right after On my way","Long names and prices no longer get cut off"]')
on conflict (app, version, side) do update set items = excluded.items, fixes = excluded.fixes;
