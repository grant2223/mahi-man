-- Cairns suburbs (30 Dec, found testing Post a job): Sundown is in the Southern Downs near the NSW border, not Cairns,
-- and nothing uses it; Kuranda sat at Tully's position, about 130 km south of the real town.
delete from public.suburbs where id = 985 and name = 'Sundown' and area_id = 1;
update public.suburbs set lat = -16.8198, lng = 145.6382 where id = 899 and name = 'Kuranda';
