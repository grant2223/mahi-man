-- Edit a posted job while it is still open (nobody booked yet): name, what needs doing, what's not included,
-- street address, suburb (same area), how to get in, and the time. Only the customer who posted it can edit it.
-- Same rules as posting (create_job). Anyone who already said they're free is told what changed.
-- Booked jobs can't be edited here: a booked worker is never moved silently.
create or replace function public.job_edit(p_job uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  j jobs; n jobs;
  v_inc text[]; v_exc text[]; v_title text; v_sub int; v_asap boolean; v_at timestamptz;
  v_what text[] := '{}'; v_cat text; o record;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.customer_id is distinct from auth.uid() then raise exception 'That job is not yours to change'; end if;
  if j.status not in ('searching', 'awaiting_payment') then raise exception 'Only an open job can be changed. Once someone is booked, message them instead.'; end if;
  p := coalesce(p, '{}'::jsonb);
  n := j;

  if p ? 'title' then
    v_title := nullif(left(trim(coalesce(p->>'title', '')), 60), '');
    n.title := coalesce(v_title, j.title);
  end if;
  if p ? 'details' then
    if length(trim(coalesce(p->>'details', ''))) < 15 then raise exception 'Say exactly what you want done'; end if;
    n.details := trim(p->>'details');
  end if;
  if p ? 'included' then
    select coalesce(array_agg(left(trim(x), 80)), '{}') into v_inc from jsonb_array_elements_text(coalesce(p->'included', '[]')) x where trim(x) <> '';
    if cardinality(v_inc) < 1 then raise exception 'Add at least one thing that needs doing'; end if;
    if cardinality(v_inc) > 12 then raise exception 'Up to 12 items in each list'; end if;
    n.included := v_inc;
  end if;
  if p ? 'excluded' then
    select coalesce(array_agg(left(trim(x), 80)), '{}') into v_exc from jsonb_array_elements_text(coalesce(p->'excluded', '[]')) x where trim(x) <> '';
    if cardinality(v_exc) > 12 then raise exception 'Up to 12 items in each list'; end if;
    n.excluded := v_exc;
  end if;
  if p ? 'address' then
    if length(trim(coalesce(p->>'address', ''))) < 3 then raise exception 'Add the street address'; end if;
    n.address := trim(p->>'address');
  end if;
  if p ? 'notes' then n.notes := coalesce(p->>'notes', ''); end if;
  if p ? 'suburb_id' then
    v_sub := (p->>'suburb_id')::int;
    if not exists (select 1 from suburbs s join suburbs c on c.id = j.suburb_id where s.id = v_sub and s.area_id is not distinct from c.area_id) then
      raise exception 'Select a suburb in the same area';
    end if;
    n.suburb_id := v_sub;
  end if;
  if p ? 'asap' or p ? 'start_at' then
    v_asap := coalesce((p->>'asap')::boolean, false);
    if v_asap then
      if not j.asap then n.asap := true; n.start_at := now(); end if;
    else
      v_at := (p->>'start_at')::timestamptz;
      if v_at is null then raise exception 'Select a day and a start time'; end if;
      if v_at < now() + interval '55 minutes' or v_at > now() + interval '6 days' then raise exception 'Pick a time from an hour to 5 days ahead'; end if;
      n.asap := false; n.start_at := v_at;
    end if;
  end if;

  -- What changed, in words for the people who already replied.
  if n.title is distinct from j.title or n.details is distinct from j.details or n.included is distinct from j.included or n.excluded is distinct from j.excluded then v_what := array_append(v_what, 'what needs doing'); end if;
  if n.suburb_id is distinct from j.suburb_id then v_what := array_append(v_what, 'the suburb'); end if;
  if n.asap is distinct from j.asap or n.start_at is distinct from j.start_at then v_what := array_append(v_what, 'the time'); end if;
  -- The street address and how to get in are only shared with the person chosen, so a change there is saved without telling anyone.
  if cardinality(v_what) = 0 and n.notes is not distinct from j.notes and n.address is not distinct from j.address then return; end if;

  update jobs set title = n.title, details = n.details, included = n.included, excluded = n.excluded,
         address = n.address, notes = n.notes, suburb_id = n.suburb_id, asap = n.asap, start_at = n.start_at
   where id = p_job returning * into n;

  -- A later time after replies closed reopens them, the same as set_job_time.
  if 'the time' = any(v_what) and n.quote_cap is not null and n.closes_at is not null and n.closes_at <= now() then
    update jobs set closes_at = public.reply_window_end(n, now()), decide_by = public.reply_window_end(n, now()) + interval '48 hours'
     where id = p_job returning * into n;
  end if;

  if n.status = 'searching' and cardinality(v_what) > 0 then
    select coalesce(c.name, 'Job') into v_cat from job_types t left join categories c on c.id = t.category_id where t.id = n.job_type_id;
    for o in select worker_id from job_offers where job_id = p_job and status = 'pending' and (expires_at is null or expires_at > now()) loop
      perform public.notify(o.worker_id,
        format('%s changed %s', public.first_name(n.customer_id), regexp_replace(array_to_string(v_what, ', '), ', ([^,]*)$', ' and \1')),
        format('%s. %s. Check it still suits you.', coalesce(n.title, v_cat),
          case when n.asap then 'As soon as possible' else to_char(n.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end),
        case when n.trade then '/work?trade=feed' else '/work' end, null, jsonb_build_object('job', n.id));
    end loop;
    -- Workers who haven't seen it yet (a new suburb or time can bring new people in).
    if 'the time' = any(v_what) or 'the suburb' = any(v_what) then perform public.notify_new_job(n); end if;
  end if;
end $function$;

revoke all on function public.job_edit(uuid, jsonb) from public, anon;
grant execute on function public.job_edit(uuid, jsonb) to authenticated;
