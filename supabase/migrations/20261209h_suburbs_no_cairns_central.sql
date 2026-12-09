-- Follow-on to 20261209g: Cairns Central is the shopping centre, not a suburb. Nothing pointed at it when removed.
-- Applied live by the cloud chat on 9 December 2026.
delete from public.suburbs s
where s.name = 'Cairns Central'
  and not exists (select 1 from public.jobs where suburb_id = s.id)
  and not exists (select 1 from public.partners where suburb_id = s.id)
  and not exists (select 1 from public.profiles where home_suburb_id = s.id or tax_suburb_id = s.id)
  and not exists (select 1 from public.worker_extra_suburbs where suburb_id = s.id)
  and not exists (select 1 from public.workers where base_suburb_id = s.id);
