-- Workers can be paid in cash, so PayID or a bank account is no longer needed to be approved, go online,
-- say they're free for a job or join as a tradie. The one place it still counts: a job where the customer
-- chose "Pay via bank transfer" only goes to workers who have given PayID or bank details.
--
-- Each function is edited in place from its live definition, removing only the PayID/bank check, so nothing
-- else in them changes. Each edit must match exactly once, or the whole migration stops.

do $$
declare d text; n text;
begin
  -- Going online.
  d := pg_get_functiondef('public.set_online(boolean)'::regprocedure);
  n := replace(d, E'  if p_online and not public.can_be_paid(w) then raise exception ''Add your PayID or bank account to go online''; end if;\n', '');
  if n = d then raise exception 'set_online: check not found'; end if;
  execute n;

  -- Saying you're free for a job, or quoting. Bank-transfer jobs are already filtered by worker_eligible below.
  d := pg_get_functiondef('public.offer_job(uuid,integer,integer,text,timestamp with time zone)'::regprocedure);
  n := replace(d, E'  if not public.can_be_paid(w) then raise exception ''Add your PayID or bank account to go online''; end if;\n', '');
  if n = d then raise exception 'offer_job: check not found'; end if;
  execute n;

  -- Joining as a tradie.
  d := pg_get_functiondef('public.trade_join(text,text,text)'::regprocedure);
  n := replace(d, E'  if not public.can_be_paid((select w from workers w where w.id = auth.uid())) then raise exception ''Add your PayID or bank account to go online''; end if;\n', '');
  if n = d then raise exception 'trade_join: check not found'; end if;
  execute n;

  -- Which jobs reach a worker: bank details only matter when the customer chose bank transfer.
  d := pg_get_functiondef('public.worker_eligible(workers,jobs)'::regprocedure);
  n := replace(d, 'j.customer_id <> w.id and public.can_be_paid(w)', 'j.customer_id <> w.id and (j.pay_method is distinct from ''bank'' or public.can_be_paid(w))');
  if n = d then raise exception 'worker_eligible: check not found'; end if;
  execute n;

  -- The "finish your profile" step on Work: photo and ID only.
  d := pg_get_functiondef('public.worker_home()'::regprocedure);
  n := replace(d, 'from profiles p where p.id = w.id) and public.can_be_paid(w),', 'from profiles p where p.id = w.id),');
  if n = d then raise exception 'worker_home: check not found'; end if;
  execute n;

  -- Approval: drop the PayID/bank step.
  d := pg_get_functiondef('public.worker_status()'::regprocedure);
  n := replace(d, E'    ''abn'', coalesce(w.payid, '''') <> '''' or (coalesce(w.bsb, '''') <> '''' and coalesce(w.account_number, '''') <> ''''),\n', '');
  if n = d then raise exception 'worker_status: check not found'; end if;
  execute n;
end $$;

-- Where a worker is based. Sign-up asks "where you're based" but saved it only as their home suburb, so most
-- workers had no base: never approved, never matched to a job, while the app showed them "Cairns, 15 km".
-- A worker with no base now takes their home suburb, now and whenever the worker row is saved.
update workers w set base_suburb_id = p.home_suburb_id
  from profiles p where p.id = w.id and w.base_suburb_id is null and p.home_suburb_id is not null;

create or replace function public.worker_base_default() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.base_suburb_id is null then
    select home_suburb_id into new.base_suburb_id from profiles where id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists worker_base_default on workers;
create trigger worker_base_default before insert or update on workers
  for each row execute function public.worker_base_default();
