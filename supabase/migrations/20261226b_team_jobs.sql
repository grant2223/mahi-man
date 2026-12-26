-- Jobs for more than one person (26 Dec, approved by Grant): Plus members and businesses ask for up to 10 people.
-- Workers see one listing and reply to it. The customer picks each person from the replies. Each pick gets a job of
-- its own (a copy of the listing, linked by team_id), so each person has their own start code, map, photos, pay and
-- review, using everything that already works for one person. The listing itself is filled last.

alter table jobs add column if not exists team_size int not null default 1 check (team_size between 1 and 10);
alter table jobs add column if not exists team_id uuid references jobs(id) on delete set null;
create index if not exists jobs_team_id on jobs(team_id) where team_id is not null;

-- How many people. Customer only, before anyone is booked. More than one needs Plus or a business account.
create or replace function set_team_size(p_job uuid, p_people int)
returns void language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found then raise exception 'Job not found'; end if;
  if j.status not in ('searching', 'awaiting_payment') or j.worker_id is not null or j.team_id is not null then
    raise exception 'You can only change how many people before anyone is booked'; end if;
  if j.trade then raise exception 'Trade jobs are for one business'; end if;
  if p_people is null or p_people not between 1 and 10 then raise exception 'Pick 1 to 10 people'; end if;
  if p_people > 1 and not (public.is_plus(j.customer_id) or public.is_business(j.customer_id)) then
    raise exception 'PLUS_NEEDED: More than one person comes with Plus.'; end if;
  if p_people > 1 and coalesce((select prepay_required from profiles where id = j.customer_id), false) and public.payments_live() then
    raise exception 'Jobs for more than one person aren''t open on your account yet'; end if;
  update jobs set team_size = p_people where id = p_job;
end $$;

-- Live jobs on a team: everyone booked and not cancelled.
create or replace function team_live(s job_status) returns boolean language sql immutable as $$
  select s in ('accepted', 'in_progress', 'finished', 'confirmed', 'disputed')
$$;

-- The customer picked p_worker from the listing's replies. Returns the job to book them on: a new copy of the listing
-- while there are spots left after this one, or the listing itself for the last spot. The reply moves with them.
-- The app then books that job the usual way (booking fee, start code, You got the job).
create or replace function team_slot(p_job uuid, p_worker uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare l jobs; v_booked int; v_slot uuid; r jobs;
begin
  select * into l from jobs where id = p_job and customer_id = auth.uid() for update;
  if not found or l.status <> 'searching' then raise exception 'This job already has everyone'; end if;
  if l.team_size <= 1 or l.team_id is not null then return l.id; end if;
  if exists (select 1 from jobs where team_id = l.id and worker_id = p_worker and team_live(status)) then
    raise exception 'They''re already on your team'; end if;
  select count(*) into v_booked from jobs where team_id = l.id and worker_id is not null and team_live(status);
  if v_booked >= l.team_size - 1 then return l.id; end if;

  -- A spot left open by an earlier try (a card that needed checking) is used again.
  select id into v_slot from jobs where team_id = l.id and worker_id is null and status = 'searching' order by created_at limit 1 for update;
  if v_slot is not null then
    if exists (select 1 from job_offers where job_id = v_slot and worker_id = p_worker and status = 'pending' and expires_at > now()) then
      return v_slot; end if;
    -- Anyone else's reply waiting there goes back to the listing.
    update job_offers set job_id = l.id where job_id = v_slot and status = 'pending'
      and not exists (select 1 from job_offers x where x.job_id = l.id and x.worker_id = job_offers.worker_id);
    delete from job_offers where job_id = v_slot and status = 'pending';
  end if;

  if not exists (select 1 from job_offers where job_id = l.id and worker_id = p_worker and status = 'pending' and expires_at > now()) then
    raise exception 'That offer has run out. Pick someone else.'; end if;

  if v_slot is null then
    r := jsonb_populate_record(null::jobs, to_jsonb(l) || jsonb_build_object(
      'id', gen_random_uuid(), 'team_id', l.id, 'worker_id', null, 'status', 'searching', 'created_at', now(), 'searching_at', now(),
      'accepted_at', null, 'started_at', null, 'finished_at', null, 'confirmed_at', null, 'cancelled_at', null, 'code_attempts', 0,
      'eta_at', null, 'customer_paid_at', null, 'worker_received_at', null, 'payment_intent_id', null, 'transfer_id', null,
      'dispute_reason', null, 'invited', '{}'::uuid[], 'open_notified', true, 'widened_notified', true, 'trade_notified', true,
      'boosted', false, 'done_items', '{}'::text[], 'confirm_asked_at', null, 'day_confirmed_at', null,
      'fee_payment_intent', null, 'fee_paid_at', null, 'fee_refunded_at', null,
      'on_way_at', null, 'on_way_lat', null, 'on_way_lng', null, 'arrived_at', null, 'arrived_lat', null, 'arrived_lng', null,
      'eta_changed_at', null, 'eta_reason', null, 'eta_ok_at', null, 'cancelled_by', null, 'cancel_kind', null, 'cancel_fee_cents', 0,
      'cancel_reason', null, 'repeat_id', null, 'asked_at_time', null, 'asked_at', null, 'picked_up_at', null, 'delivered_at', null,
      'gift_cents', 0));
    -- Workers were told about the listing already: the copy is quiet.
    perform set_config('mm.team_copy', 'on', true);
    insert into jobs select r.*;
    perform set_config('mm.team_copy', 'off', true);
    v_slot := r.id;
    insert into job_media(job_id, path, kind, sort) select v_slot, path, kind, sort from job_media where job_id = l.id;
    insert into job_ends(job_id, stop, name, phone) select v_slot, stop, name, phone from job_ends where job_id = l.id;
  end if;

  update job_offers set job_id = v_slot where job_id = l.id and worker_id = p_worker;
  return v_slot;
end $$;

-- Who's on the team: for the customer (everyone) and for each worker on it (the others).
create or replace function job_team(p_job uuid)
returns table(worker_id uuid, full_name text, photo_path text, job_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare j jobs; v_lead uuid;
begin
  select * into j from jobs where id = p_job;
  if not found or not (j.customer_id = auth.uid() or j.worker_id = auth.uid() or public.is_admin()) then return; end if;
  v_lead := coalesce(j.team_id, j.id);
  return query
    select x.worker_id, p.full_name, p.photo_path, x.id from jobs x join profiles p on p.id = x.worker_id
    where (x.id = v_lead or x.team_id = v_lead) and x.worker_id is not null and team_live(x.status)
      and x.worker_id is distinct from auth.uid()
    order by x.accepted_at;
end $$;

grant execute on function set_team_size(uuid, int), team_slot(uuid, uuid), job_team(uuid) to authenticated;
revoke execute on function set_team_size(uuid, int), team_slot(uuid, uuid), job_team(uuid) from anon;

-- New-job alerts skip the team copies (the listing already told everyone). Otherwise unchanged.
create or replace function public.jobs_push()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare c text := public.first_name(new.customer_id);
begin
  if new.status = 'searching' and (tg_op = 'INSERT' or old.status is distinct from 'searching')
     and coalesce(current_setting('mm.team_copy', true), 'off') <> 'on' then
    perform public.notify_new_job(new);
  end if;
  if tg_op = 'UPDATE' then
    if new.status = 'accepted' and old.status = 'searching' and new.worker_id is not null then
      perform public.notify(new.worker_id, 'You got the job',
        format('%s chose you. %s', c, case when new.asap then format('They''re expecting you by %s.', to_char(new.eta_at at time zone 'Australia/Brisbane', 'FMHH12:MI am'))
          else format('See you %s.', to_char(new.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am')) end),
        '/work', null, jsonb_build_object('job', new.id, 'email', 'You got the job'));
    end if;
    if new.status = 'finished' and old.status is distinct from 'finished' then
      perform public.notify(new.customer_id, format('%s is done', public.first_name(new.worker_id)),
        format('Check the photos, then pay %s $%s.', public.first_name(new.worker_id), (new.price_cents + coalesce(new.extra_cents,0)) / 100),
        '/job/' || new.id, null, jsonb_build_object('job', new.id));
    end if;
    if new.customer_paid_at is not null and old.customer_paid_at is null and new.worker_id is not null then
      perform public.notify(new.worker_id, format('%s paid you $%s', c, (new.price_cents + coalesce(new.extra_cents,0)) / 100),
        'Tap to confirm you received it.', '/work', null, jsonb_build_object('job', new.id, 'email', 'Payment'));
    end if;
    if new.status = 'cancelled' and old.status in ('accepted','in_progress') and old.worker_id is not null and new.cancelled_by is distinct from 'customer' then
      perform public.notify(old.worker_id, 'Job cancelled', format('%s cancelled %s.', c, coalesce(new.title, 'the job')), '/work', null, jsonb_build_object('job', new.id, 'email', 'Job cancelled'));
    end if;
  end if;
  return null;
end $function$;
