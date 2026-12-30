-- 30 Dec: staff alerts pointed at '/admin', so tapping one on a phone opened admin inside the app. Every staff link now
-- goes to admin.mahiman.app in the browser; the apps refuse /admin and /console as well.
do $$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and pg_get_functiondef(p.oid) like '%''/admin%' and p.proname <> 'alerts_no_staff_links' loop
    d := replace(pg_get_functiondef(r.oid), '''/admin', '''https://admin.mahiman.app');
    execute d;
  end loop;
end $$;

create or replace function public.alerts_no_staff_links() returns trigger language plpgsql set search_path = public as $$
begin
  if new.url like '/admin%' then new.url := 'https://admin.mahiman.app' || substr(new.url, 7);
  elsif new.url like '/console%' then new.url := 'https://mahiman.app' || new.url;
  end if;
  return new;
end $$;
drop trigger if exists alerts_no_staff_links on public.alerts;
create trigger alerts_no_staff_links before insert or update of url on public.alerts for each row execute function public.alerts_no_staff_links();

update public.alerts set url = url where url like '/admin%' or url like '/console%';
