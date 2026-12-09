-- Follow-on to 20261209f. The Australia Post file also names post offices after the street they sit on
-- (Cairns Mcleod Street, Rundle Mall, South Perth Angelo St) and gives its own postcode to universities,
-- hospitals, Parliament House, some Westfield centres, RAAF and navy bases. None of them is a place anyone
-- lives or books work, and they showed up in every suburb picker (found searching Cairns on 9 December 2026).
-- Real places with similar names stay: Golden Square, Noarlunga Centre, Kwinana Town Centre, Eastgardens,
-- Westfield (WA), Commonwealth Hill, Mailer Flat, Mailors Flat, Burma Road, Claude Road, Dargal Road,
-- Ropers Road, Stroud Road, Tetoora Road, Walcha Road.
-- When this was written nothing pointed at any of them (69 rows; Parliament House is four).
-- Anything a job, profile, worker, extra area or partner points at when this runs keeps its row.

delete from public.suburbs s
where s.name in (
    -- post offices named after their street
    'Bedford Road','Blenheim Road','Brighton Nathan Street','Brighton Road','Brisbane Adelaide Street',
    'Cairns Mcleod Street','Casula Mall','Glenelg Jetty Road','Halifax Street','Healesville Main Street',
    'Hutt Street','Missenden Road','North Adelaide Melbourne St','North Road','Orange Moulder Street',
    'Rundle Mall','Salisbury North Whites Road','South Perth Angelo St','Station Arcade','Sturt Street',
    'Warringah Mall',
    -- delivery points, shopping centres and institutions with their own postcode
    'Ballarat Roadside Delivery','Forster Shopping Village','Hurstville Westfield','Liverpool Westfield',
    'North Sydney Shoppingworld','Parramatta Westfield','Parliament House','City West Campus',
    'Central Queensland University','Charles Sturt University','Deakin University','Flinders University',
    'Griffith University','James Cook University','La Trobe University','Melbourne University',
    'Monash University','Newcastle University','The University Of Sydney','University Of Canberra',
    'University Of Melbourne','University Of Tasmania',
    'Mater Hospital','Princess Alexandra Hospital','Rockhampton Hospital','Royal Melbourne Hospital',
    'Royal North Shore Hospital',
    'East Sale Raaf','Edinburgh Raaf','Fairbairn Raaf','Laverton Raaf','Raaf Base Darwin','Raaf Waggrakine',
    'Sale East Raaf','Tindal Raaf','Wagga Wagga Raaf','Williams Raaf',
    'Hmas Albatross','Hmas Creswell','Hmas Harman','Hmas Kuttabul','Hmas Platypus','Hmas Rushcutters',
    'Hmas Waterhen','Hmas Watson'
  )
  and not exists (select 1 from public.jobs where suburb_id = s.id)
  and not exists (select 1 from public.partners where suburb_id = s.id)
  and not exists (select 1 from public.profiles where home_suburb_id = s.id or tax_suburb_id = s.id)
  and not exists (select 1 from public.worker_extra_suburbs where suburb_id = s.id)
  and not exists (select 1 from public.workers where base_suburb_id = s.id);
