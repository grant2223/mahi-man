-- my_offers: a quote on a job the customer cancelled now reads 'cancelled'.
-- Before, it came back as 'expired' (trade) or 'lost' (helping hand), so the
-- worker was told "didn't choose anyone" or "went with someone else" when the
-- customer had actually cancelled the job. Same columns, so no drop is needed.
create or replace function public.my_offers()
 returns table(job_id uuid, title text, category text, icon text, suburb text, pay_cents integer, eta_minutes integer, expires_at timestamp with time zone, status text, customer_name text, trade boolean, can_come_at timestamp with time zone, included text, cover_path text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select j.id, coalesce(j.title, jt.name), c.name, coalesce(c.icon,'other'), s.name, coalesce(o.price_cents, j.price_cents), o.eta_minutes, o.expires_at,
         case when j.status = 'cancelled' and o.status in ('pending','lost') then 'cancelled'
              when o.status = 'pending' and j.status <> 'searching' then 'lost'
              when o.status = 'pending' and o.expires_at <= now() then case when j.trade then 'expired' else 'lost' end
              when o.status = 'lost' and j.trade and j.worker_id is null then 'expired'
              else o.status end,
         split_part(p.full_name,' ',1), j.trade, o.can_come_at, o.included,
         (select m.path from job_media m where m.job_id = j.id and m.kind = 'photo' order by m.sort limit 1)
  from job_offers o join jobs j on j.id = o.job_id join job_types jt on jt.id = j.job_type_id
  left join categories c on c.id = jt.category_id join suburbs s on s.id = j.suburb_id join profiles p on p.id = j.customer_id
  where o.worker_id = auth.uid() and o.created_at > now() - case when j.trade then interval '3 days' else interval '1 day' end and o.status in ('pending','ignored','lost')
  order by o.created_at desc
$function$;
