-- Tradie sign-up could never finish for a licensed trade.
-- Step 3 (Your services) saves the trade, step 4 (Licences) uploads the proof.
-- The guard on worker_skills refused a licensed trade until the licence was verified,
-- so saving step 3 failed with "Plumbing work needs a verified plumbing licence"
-- and step 4 could never be reached.
--
-- Trade services may now be saved first. Nothing unlicensed gets through, because every place
-- that matters checks the licence when it's used: worker_eligible (matching and offer_job quotes),
-- worker_profile, work_in and offer_extras only show licensed trades, and admin_tradies /
-- top_checks_of list the tradie as waiting on a licence.
-- Helping-hand skills that need a credential (not trade) keep the guard.
create or replace function public.guard_worker_skill()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare k skills;
begin
  select * into k from skills where id = new.skill_id;
  if not found or not k.active then raise exception 'That skill is not available'; end if;
  if not k.trade and k.credential_type_id is not null and not public.has_credential(new.worker_id, k.credential_type_id) then
    raise exception '% needs a verified %', k.name, (select lower(name) from credential_types where id = k.credential_type_id);
  end if;
  return new;
end $function$;
