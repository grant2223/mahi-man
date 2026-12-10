-- Best quality jobs: open to Business accounts as well as Plus members.
-- The console offers Best quality to every business, but posting one failed with "Top quality is for Plus members"
-- because the check only looked at Plus. Same function, one line changed (and the message uses the app's own name).
CREATE OR REPLACE FUNCTION public.create_job_v3(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean, p_start_at timestamp with time zone, p_details text, p_media jsonb, p_price_cents integer, p_invited uuid[], p_open_after_minutes integer, p_included text[], p_excluded text[], p_skills integer[], p_budget_min_cents integer, p_budget_max_cents integer, p_pay_method text, p_urgent boolean DEFAULT false, p_title text DEFAULT NULL::text, p_extra_categories integer[] DEFAULT '{}'::integer[], p_price_unit text DEFAULT 'fixed'::text, p_unit_price_cents integer DEFAULT NULL::integer, p_unit_qty numeric DEFAULT NULL::numeric, p_priority text DEFAULT 'good'::text, p_kind text DEFAULT NULL::text, p_size text DEFAULT NULL::text, p_access text DEFAULT NULL::text, p_women_only boolean DEFAULT false, p_skill_types integer[] DEFAULT '{}'::integer[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false); j jobs; v_types int[];
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select what matters most'; end if;
  if p_priority = 'best' and not (public.is_plus(auth.uid()) or public.is_business(auth.uid())) then raise exception 'Best quality is for Plus and Business members'; end if;
  if v_women and not exists (select 1 from profiles where id = auth.uid() and gender = 'woman') then v_women := false; end if;
  v_types := coalesce(array(select t.id from skill_types t where t.active and t.id = any(coalesce(p_skill_types, '{}')) and t.skill_id = any(coalesce(p_skills, '{}'))), '{}');
  perform set_config('mm.job_extra', jsonb_build_object('priority', coalesce(p_priority, 'good'), 'kind', p_kind, 'size', p_size, 'access', p_access,
    'women_only', v_women, 'types', to_jsonb(v_types))::text, true);
  v_id := public.create_job(p_job_type, p_suburb, p_address, p_notes, p_asap, p_start_at, p_details, p_media, p_price_cents, p_invited, p_open_after_minutes,
    p_included, p_excluded, p_skills, p_budget_min_cents, p_budget_max_cents, p_pay_method, coalesce(p_urgent, false), p_title, p_extra_categories, p_price_unit, p_unit_price_cents, p_unit_qty);
  perform set_config('mm.job_extra', '', true);
  update jobs set quote_cap = greatest(5, least(8, coalesce((select c.quote_cap from job_types t join categories c on c.id = t.category_id where t.id = p_job_type), 5)))
   where id = v_id returning * into j;
  update jobs set closes_at = public.reply_window_end(j, coalesce(j.searching_at, now())) where id = v_id returning * into j;
  update jobs set decide_by = j.closes_at + interval '48 hours' where id = v_id;
  return v_id;
end $function$;
