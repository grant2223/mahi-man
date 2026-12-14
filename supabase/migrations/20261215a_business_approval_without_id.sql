-- A business (console: Get work) is checked on its ABN, business details, trades, area, insurance and licences,
-- not on one person's photo ID. worker_status approves a business with a valid ABN, a base suburb and trades.
-- Jobs that aren't trade jobs (the phone app's on-demand work) still need a verified ID, so nothing changes there.

CREATE OR REPLACE FUNCTION public.worker_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  w workers; p profiles;
  pilot boolean := coalesce((select value from settings where key = 'pilot_mode'), 'false') = 'true';
  steps jsonb; ok boolean; idv boolean; biz boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into w from workers where id = uid;
  select * into p from profiles where id = uid;
  idv := coalesce(p.id_status = 'verified', false);
  biz := w.business_kind is not null and coalesce(trim(w.business_name), '') <> '' and public.abn_valid(coalesce(w.abn, ''));
  steps := jsonb_build_object(
    'photo', p.photo_path is not null and p.full_name is not null and p.full_name <> '',
    'id_and_bank', case when pilot then idv else coalesce(w.payouts_ready, false) and idv end,
    'area', w.base_suburb_id is not null,
    'jobs', exists (select 1 from worker_job_types where worker_id = uid));
  ok := (not exists (select 1 from jsonb_each(steps) where value = 'false'::jsonb)
         or (biz and w.base_suburb_id is not null and exists (select 1 from worker_job_types where worker_id = uid)))
        and not coalesce(w.suspended, false);
  update workers set id_verified = idv, approved = ok, online = case when ok then online else false end
   where id = uid and (id_verified is distinct from idv or approved is distinct from ok or (not ok and online));
  return jsonb_build_object('steps', steps, 'approved', ok, 'suspended', coalesce(w.suspended, false), 'pilot', pilot,
    'id_status', coalesce(p.id_status, 'none'), 'id_note', p.id_note, 'business', biz);
end $function$;

CREATE OR REPLACE FUNCTION public.worker_eligible(w workers, j jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select w.approved and not w.suspended and not w.needs_review and w.base_suburb_id is not null and j.customer_id <> w.id and (j.pay_method is distinct from 'bank' or public.can_be_paid(w))
    and (j.trade or coalesce(w.id_verified, false))
    and public.is_test(w.id) = public.is_test(j.customer_id)
    and (public.abn_ok(w.abn) or not coalesce((select b.abn_only and b.until > now() from public.business_account_of(j.customer_id) b where b.id is not null), false))
    and (not j.women_only or exists (select 1 from profiles p where p.id = w.id and p.gender = 'woman'))
    and not exists (select 1 from skills k where k.id = any(j.skill_ids) and k.credential_type_id is not null
                    and not public.has_credential(w.id, k.credential_type_id))
    and case
      when w.id = any(j.invited) then true
      else (w.online or j.trade)
        and exists (select 1 from worker_job_types t join job_types a on a.id = t.job_type_id join job_types b on b.id = j.job_type_id
                    where t.worker_id = w.id and (a.category_id = b.category_id or a.category_id = any(coalesce(j.extra_categories, '{}'))))
        and (not (select needs_insurance from job_types where id = j.job_type_id) or j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not j.trade or (w.insurance_expiry is not null and w.insurance_expiry >= current_date))
        and (not (select needs_vehicle from job_types where id = j.job_type_id) or w.has_vehicle)
        and (not (select needs_driver from job_types where id = j.job_type_id) or public.has_credential(w.id, public.driver_type()))
        and (km_between(w.base_suburb_id, j.suburb_id) <=
              case when j.boosted or j.searching_at < now() - make_interval(mins => setting_int('widen_after_minutes'))
                   then greatest(w.radius_km, least(w.radius_km * 2, setting_int('widen_max_km', 50)))
                   else w.radius_km end
             or exists (select 1 from worker_extra_suburbs x where x.worker_id = w.id and x.suburb_id = j.suburb_id))
    end
$function$;
