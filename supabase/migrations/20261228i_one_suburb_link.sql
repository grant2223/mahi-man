-- Get help showed no jobs (28 Dec): since 20261226a, jobs had two links to suburbs (suburb_id and drop_suburb_id), so every
-- app query asking for suburbs(name) came back "ambiguous" (HTTP 300) and the list was empty. Nothing embeds the drop-off
-- link, so it goes; a trigger keeps drop_suburb_id pointing at a real suburb instead.
alter table public.jobs drop constraint if exists jobs_drop_suburb_id_fkey;

create or replace function public.jobs_drop_suburb_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.drop_suburb_id is not null and not exists (select 1 from suburbs where id = new.drop_suburb_id) then
    raise exception 'Select the drop-off suburb';
  end if;
  return new;
end $function$;

drop trigger if exists jobs_drop_suburb_check on public.jobs;
create trigger jobs_drop_suburb_check before insert or update of drop_suburb_id on public.jobs
  for each row execute function public.jobs_drop_suburb_check();
