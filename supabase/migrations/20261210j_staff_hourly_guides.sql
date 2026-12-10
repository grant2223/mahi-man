-- Price guides for the staffing kinds of work businesses book by the hour. Before, Hospitality staff and Promo staff had
-- no hourly guide, and Warehouse, Retail, Reception and Event set-up had no guide at all, so a café booking a kitchen hand
-- by the hour saw a whole-job price, or nothing.
-- Mahi Man blend, Dec 2026 (guides only, never a quote):
--   Fair Work casual minimum about $33/hr from 1 Jul 2026 (award base plus 25% casual loading);
--   Seek casual listings in QLD: kitchen hand $32 to $47/hr, retail $33 to $47/hr, waiting staff about $41/hr;
--   staffing platforms: hospitality floor staff up to $40/hr, pick packers up to $36/hr, forklift up to $40/hr.
-- Job ranges are the hourly range over a usual shift (4 hours, 6 for warehouse).
update job_types set hour_lo_cents = 3500, hour_hi_cents = 4800,
  range_source = range_source || '; hourly: Fair Work casual min ~$33 (Jul 2026), Seek QLD kitchen hand $32-47, staffing platforms up to $40'
  where category_id = 210 and hour_lo_cents is null;
update job_types set hour_lo_cents = 3500, hour_hi_cents = 5000,
  range_source = range_source || '; hourly: Fair Work casual min ~$33 (Jul 2026), staffing platforms and Seek promo listings'
  where category_id = 211 and hour_lo_cents is null;
update job_types set range_lo_cents = 21000, range_mid_cents = 24000, range_hi_cents = 30000, hour_lo_cents = 3500, hour_hi_cents = 4500, price_cents = 24000,
  range_source = 'Mahi Man blend, Dec 2026: Fair Work casual min ~$33 (Jul 2026), staffing platforms pick packers up to $36 and forklift up to $40, 6 hr shift'
  where category_id = 217 and range_lo_cents is null;
update job_types set range_lo_cents = 14000, range_mid_cents = 16500, range_hi_cents = 20000, hour_lo_cents = 3400, hour_hi_cents = 4500, price_cents = 16500,
  range_source = 'Mahi Man blend, Dec 2026: Fair Work retail L1 casual ~$32-33 (Jul 2026), Seek QLD retail casual $33-47, 4 hr shift'
  where category_id = 218 and range_lo_cents is null;
update job_types set range_lo_cents = 14000, range_mid_cents = 17000, range_hi_cents = 20000, hour_lo_cents = 3500, hour_hi_cents = 4500, price_cents = 17000,
  range_source = 'Mahi Man blend, Dec 2026: Fair Work clerks L2 casual ~$34 (Jul 2026), Seek QLD reception casual listings, 4 hr shift'
  where category_id = 219 and range_lo_cents is null;
update job_types set range_lo_cents = 16000, range_mid_cents = 22000, range_hi_cents = 32000, hour_lo_cents = 3800, hour_hi_cents = 6000, price_cents = 22000,
  range_source = 'Mahi Man blend, Dec 2026: event crew and AV casual listings, Fair Work casual min ~$33 (Jul 2026), 4 hr set-up'
  where category_id = 213 and range_lo_cents is null;
