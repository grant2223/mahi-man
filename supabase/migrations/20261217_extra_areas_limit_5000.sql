-- Where you work adds whole regions in one tap (Sydney has 1,103 suburbs), so a business can cover up to 5,000 suburbs (was 300).
create or replace function public.save_extra_areas(p_suburbs integer[])
 returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce(array_length(p_suburbs, 1), 0) > 5000 then raise exception 'That''s too many suburbs'; end if;
  delete from worker_extra_suburbs w where w.worker_id = auth.uid() and not (w.suburb_id = any(coalesce(p_suburbs, '{}')));
  insert into worker_extra_suburbs (worker_id, suburb_id)
    select auth.uid(), s.id from suburbs s where s.id = any(coalesce(p_suburbs, '{}'))
    on conflict do nothing;
end $function$;
