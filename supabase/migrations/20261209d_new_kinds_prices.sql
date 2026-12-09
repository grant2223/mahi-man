-- Price guides and trade kinds for the 10 kinds of work added on 9 December 2026.
-- Each figure is the rounded middle of at least two independent Australian sources, checked Dec 2026; sources are an internal note only.
-- Couriers and drafting stay without a guide: the sources found do not agree yet.
do $nk$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements('[["electronics", 85, 110, 150, "Mahi Man blend, Dec 2026: 3 figures from iTech Repairs price guide, Airtasker Cairns screen tasks, Fixo Australian price guide", null, null], ["martialarts", 50, 60, 100, "Mahi Man blend, Dec 2026: 3 figures from Superprof martial arts and combat, Sydney Muay Thai gym privates, Airtasker private sessions", 50, 100], ["sharpening", 60, 80, 100, "Mahi Man blend, Dec 2026: 4 figures from Chef''s Armoury x5, Port Macquarie sharpener x5, Koi Knives x5, Airtasker knife tasks", null, null], ["balloons", 290, 370, 480, "Mahi Man blend, Dec 2026: 3 figures from Event balloon company packages, Party Hire Group package, Airtasker QLD garland tasks", null, null], ["makeup", 110, 120, 150, "Mahi Man blend, Dec 2026: 4 figures from Woree salon (Cairns), Mobile artist White Rock (Cairns), Easy Weddings Cairns average, Airtasker mobile make-up", null, null]]'::jsonb) loop
    update job_types set range_lo_cents=(r->>1)::int*100, range_mid_cents=(r->>2)::int*100, range_hi_cents=(r->>3)::int*100,
      price_cents=(r->>2)::int*100, range_source=r->>4,
      hour_lo_cents=(nullif(r->>5,''))::int*100, hour_hi_cents=(nullif(r->>6,''))::int*100
    where custom_price and category_id=(select id from categories where icon=r->>0);
    if not found then raise exception 'no job type for %', r->>0; end if;
  end loop;
  -- every trade has at least one kind of work to pick
  for r in select * from jsonb_array_elements('[["Wallpapering", "Hang wallpaper on a feature wall", 1], ["Wallpapering", "Remove old wallpaper", 2], ["Motorbike mechanic", "Motorbike service", 1], ["Motorbike mechanic", "Motorbike repair", 2], ["Pre-purchase car inspection", "Pre-purchase car inspection", 1], ["Building design and drafting", "Plans for a deck or patio", 1], ["Building design and drafting", "Plans for an extension", 2], ["Building design and drafting", "House plans", 3]]'::jsonb) loop
    insert into skill_types(skill_id, name, sort, active)
    select s.id, r->>1, (r->>2)::int, true from skills s where s.trade and s.name=r->>0
      and not exists (select 1 from skill_types t where t.skill_id=s.id and t.name=r->>1);
  end loop;
  for r in select * from jsonb_array_elements('[["Wallpapering", "Hang wallpaper on a feature wall", 200, 300, 400, "Mahi Man blend, Dec 2026: 3 figures from Airtasker ACT wall tasks, Oneflare hourly x 5 hrs, Olive et Oriel installer rate"], ["Motorbike mechanic", "Motorbike service", 160, 210, 270, "Mahi Man blend, Dec 2026: 2 figures from Taverner Motorsports minor service, Airtasker motorbike mechanics"], ["Pre-purchase car inspection", "Pre-purchase car inspection", 160, 220, 290, "Mahi Man blend, Dec 2026: Airtasker QLD 135-200, RedBook Inspect from 195, mycar 244-249, RACQ fixed site 260-285; spread kept wide so cheaper mobile checks show"]]'::jsonb) loop
    insert into skill_type_prices(skill_type_id, area_id, lo_cents, mid_cents, hi_cents, source, known, checked_on)
    select t.id, (select id from areas where name='Cairns'), (r->>2)::int*100, (r->>3)::int*100, (r->>4)::int*100, r->>5, true, current_date
    from skill_types t join skills s on s.id=t.skill_id
    where s.trade and s.name=r->>0 and t.name=r->>1
    on conflict do nothing;
    if not found then raise exception 'no kind % / %', r->>0, r->>1; end if;
    n := n + 1;
  end loop;
  raise notice '% trade kinds priced', n;
end $nk$;
