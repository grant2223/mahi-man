-- Posting a job failed for everyone since 3 Dec: create_job_v3 still required p_urgent, which the app and website stopped
-- sending when Urgent was removed. p_urgent (and every parameter after it) now has a default, so the current app, the
-- website and older app versions that still send p_urgent all post. The body is unchanged.
create or replace function public.create_job_v3(p_job_type integer, p_suburb integer, p_address text, p_notes text, p_asap boolean,
  p_start_at timestamp with time zone, p_details text, p_media jsonb, p_price_cents integer, p_invited uuid[], p_open_after_minutes integer,
  p_included text[], p_excluded text[], p_skills integer[], p_budget_min_cents integer, p_budget_max_cents integer, p_pay_method text,
  p_urgent boolean default false, p_title text default null, p_extra_categories integer[] default '{}', p_price_unit text default 'fixed',
  p_unit_price_cents integer default null, p_unit_qty numeric default null,
  p_priority text default 'good', p_kind text default null, p_size text default null, p_access text default null,
  p_women_only boolean default false, p_skill_types integer[] default '{}')
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_women boolean := coalesce(p_women_only, false); j jobs; v_types int[];
begin
  if p_priority is not null and p_priority not in ('good','better','best') then raise exception 'Select what matters most'; end if;
  if p_priority = 'best' and not public.is_plus(auth.uid()) then raise exception 'Top quality is for Plus members'; end if;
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
