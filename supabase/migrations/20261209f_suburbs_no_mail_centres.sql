-- The suburb list came from the Australia Post postcode file, which also lists places that only take mail:
-- delivery, business and mail centres (Cairns Dc, Earlville Bc), post offices (Brisbane Gpo, Bathurst Street Po,
-- Puckapunyal Milpo) and shopping centres with their own postcode (Cairns Orchid Plaza, Pacific Fair).
-- Nobody lives or works at one, so they showed up as nonsense in every suburb picker. Real places whose names
-- happen to end the same way stay: Booleroo Centre, Noarlunga Centre, Clinton Centre, Kwinana Town Centre,
-- Shellharbour City Centre, Golden Square, Arumpo, Kuitpo, Mount Beppo.
-- When this was written no job, profile, worker, extra area or partner pointed at any of these (252 rows).
-- Anything that does by the time it runs keeps its suburb: those rows are skipped.

delete from public.suburbs s
where (
    s.name ~ ' (Dc|Bc|Mc|Lpo|Gpo|Po|Milpo)$'
    or s.name ~* '(delivery|mail|business) centre$'
    or s.name in (
      'Australia Fair','Bankstown Square','Bondi Junction Plaza','Booval Fair','Brentford Square','Brookside Centre',
      'Cairns Orchid Plaza','Chadstone Centre','Chermside Centre','Coffs Harbour Plaza','Enfield Plaza','Erina Fair',
      'Erindale Centre','Glynde Plaza','Helensvale Town Centre','Hilton Plaza','Indooroopilly Centre','Jamison Centre',
      'Karingal Centre','Kippax Centre','Knox City Centre','Kotara Fair','Lalor Plaza','Lansell Plaza','Macarthur Square',
      'Macquarie Centre','Manchester Square','Mildura Centre Plaza','Mitcham Shopping Centre','Northland Centre',
      'Pacific Fair','Penrith Plaza','Q Supercentre','Robina Town Centre','Rockhampton Shopping Fair','Rosebud Plaza',
      'Shellharbour Square','Southland Centre','Strathpine Centre','Sunshine Plaza','Taylor Square',
      'Toowoomba Village Fair','Torrensville Plaza','Wacol East Immigration Centre','Warriewood Shopping Square',
      'Wodonga Plaza','World Trade Centre','Wyalla Plaza','Wynnum Plaza'
    )
  )
  and not exists (select 1 from public.jobs where suburb_id = s.id)
  and not exists (select 1 from public.partners where suburb_id = s.id)
  and not exists (select 1 from public.profiles where home_suburb_id = s.id or tax_suburb_id = s.id)
  and not exists (select 1 from public.worker_extra_suburbs where suburb_id = s.id)
  and not exists (select 1 from public.workers where base_suburb_id = s.id);
