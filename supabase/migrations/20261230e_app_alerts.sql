-- App alerts split by app (Mahi Man vs Mahi Man for Business), plus alert wording, money and link fixes.
-- Wording fixes are applied as exact text swaps on the live function bodies; each swap fails loudly
-- if its old text is missing, so nothing changes silently.

create or replace function pg_temp.swap(p_fn regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if strpos(d, p_old) = 0 then raise exception 'swap: % does not contain: %', p_fn, p_old; end if;
  execute replace(d, p_old, p_new);
end $$;

-- 1. Alerts split by app.
alter table public.alerts add column if not exists app text;

CREATE OR REPLACE FUNCTION public.notify(p_user uuid, p_title text, p_body text, p_url text, p_category text DEFAULT NULL::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text := coalesce(p_data->>'kind', 'updates'); jid uuid; pic text; em text;
  v_app text := coalesce(nullif(p_data->>'app', ''),
    case when coalesce(p_data->>'kind', '') in ('trade', 'lead', 'top')
              or p_url in ('/credit', '/leads', '/quotes', '/billing', '/profile?p=level')
              or p_url like '/work?trade=%' then 'business' end);
begin
  if k in ('jobs', 'messages', 'offers')
     and not coalesce((select (alert_prefs->>k)::boolean from profiles where id = p_user), k <> 'offers') then
    return;
  end if;
  if coalesce(p_data->>'job', '') ~ '^[0-9a-f-]{36}$' then jid := (p_data->>'job')::uuid;
  elsif coalesce(p_url, '') ~ '^/job/[0-9a-f-]{36}$' then jid := substring(p_url from 6)::uuid; end if;
  if jid is not null and not coalesce((select is_admin from profiles where id = p_user), false)
     and exists (select 1 from jobs x where x.id = jid and public.is_test(x.customer_id) <> public.is_test(p_user)) then
    return;
  end if;
  if k not in ('jobs', 'messages') then
    if jid is not null then
      select path into pic from job_media where job_id = jid and kind = 'photo' order by sort limit 1;
    end if;
    pic := coalesce(nullif(p_data->>'photo', ''), pic);
    insert into alerts(user_id, title, body, url, kind, photo, broadcast_id, app)
    values (p_user, p_title, p_body, p_url, k, pic, nullif(p_data->>'broadcast', '')::bigint, v_app);
  end if;
  insert into push_queue(user_id, title, body, url, category, data) values (p_user, p_title, p_body, p_url, p_category, coalesce(p_data, '{}'));
  if p_data ? 'email' and not exists (select 1 from push_tokens where user_id = p_user) then
    em := public.email_of(p_user);
    if em is not null then
      insert into email_queue(to_email, kind, data) values (em, 'alert',
        jsonb_build_object('eyebrow', p_data->>'email', 'title', p_title, 'body', p_body, 'url', coalesce(p_url, '/')));
    end if;
  end if;
end $function$;

-- Optional p_app: no argument (old app builds) still returns everything.
drop function if exists public.my_alerts();
CREATE FUNCTION public.my_alerts(p_app text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(to_jsonb(a) - 'user_id' order by a.created_at desc), '[]'::jsonb)
  from (select * from alerts where user_id = auth.uid() and created_at > now() - interval '90 days'
          and (p_app is null or app is null or app = p_app)
        order by created_at desc limit 100) a
$function$;

drop function if exists public.alerts_unread();
CREATE FUNCTION public.alerts_unread(p_app text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(*)::int from alerts where user_id = auth.uid() and read_at is null and created_at > now() - interval '90 days'
    and (p_app is null or app is null or app = p_app)
$function$;

grant execute on function public.my_alerts(text) to authenticated, service_role;
grant execute on function public.alerts_unread(text) to authenticated, service_role;

update public.alerts set app = 'business'
 where app is null and (kind in ('trade', 'lead', 'top')
   or url in ('/credit', '/leads', '/quotes', '/billing', '/profile?p=level') or url like '/work?trade=%');

-- 2. admin_topup_paid: credit wording and money format.
select pg_temp.swap('public.admin_topup_paid(bigint)',
  $q$format('Confirmed. $%s of booking fee credit is ready to use. Your receipt is in your email.', to_char(v_credit / 100.0, 'FM999990.00'))$q$,
  $q$format('Confirmed. %s of credit is ready to use. Your receipt is in your email.', public.money_txt(v_credit))$q$);
select pg_temp.swap('public.admin_topup_paid(bigint)',
  $q$format(' (includes $%s bonus)', to_char((v_credit - t.amount_cents) / 100.0, 'FM999990.00'))$q$,
  $q$format(' (includes %s bonus)', public.money_txt(v_credit - t.amount_cents))$q$);

-- 3. admin_media_decide: reason as the sentence, work photos title, Settings link.
select pg_temp.swap('public.admin_media_decide(text,bigint,boolean,text)',
  $q$'It ' || coalesce(nullif(trim(p_reason), ''), 'didn''t meet the rules') || '. Fix it and send it again.'$q$,
  $q$coalesce(nullif(rtrim(trim(p_reason), '.'), ''), 'It didn''t meet the rules') || '. Fix it and send it again.'$q$);
select pg_temp.swap('public.admin_media_decide(text,bigint,boolean,text)',
  $q$'Your business page is updated'$q$, $q$'Your work photos are approved'$q$);
select pg_temp.swap('public.admin_media_decide(text,bigint,boolean,text)',
  $q$'/work/page'$q$, $q$'/settings?skills=1'$q$);

-- 4. admin_credential_decide: clear title, body ends with a full stop.
select pg_temp.swap('public.admin_credential_decide(uuid,text,text)',
  $q$format('%s not approved yet', t.short)$q$, $q$format('Your %s wasn''t approved', lower(t.name))$q$);
select pg_temp.swap('public.admin_credential_decide(uuid,text,text)',
  $q$coalesce(nullif(p_reason,''), 'Open the app to see what to fix.')$q$,
  $q$coalesce(nullif(regexp_replace(btrim(p_reason), '([^.!?])$', '\1.'), ''), 'Open the app to see what to fix.')$q$);

-- 5. Money shown with money_txt.
select pg_temp.swap('public.quote_change(uuid,jsonb)',
  $q$format('%s changed their quote, $%s', n, v_price / 100)$q$, $q$format('%s changed their quote, %s', n, public.money_txt(v_price))$q$);
select pg_temp.swap('public.quote_change(uuid,jsonb)',
  $q$'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep taking jobs.'$q$, $q$'PAY_FEES: You have % to pay on your Mahi Man bill. Pay it to keep taking jobs.'$q$);
select pg_temp.swap('public.jobs_push()',
  $q$format('Check the photos, then pay %s $%s.', public.first_name(new.worker_id), (new.price_cents + coalesce(new.extra_cents,0)) / 100)$q$,
  $q$format('Check the photos, then pay %s %s.', public.first_name(new.worker_id), public.money_txt(new.price_cents + coalesce(new.extra_cents,0)))$q$);
select pg_temp.swap('public.jobs_push()',
  $q$format('%s paid you $%s', c, (new.price_cents + coalesce(new.extra_cents,0)) / 100)$q$,
  $q$format('%s paid you %s', c, public.money_txt(new.price_cents + coalesce(new.extra_cents,0)))$q$);
select pg_temp.swap('public.customer_not_here(uuid)', $q$'$' || (fee / 100)::text$q$, $q$public.money_txt(fee)$q$);
select pg_temp.swap('public.mark_fee_paid(bigint)', $q$'$' || (f.amount_cents / 100)::text$q$, $q$public.money_txt(f.amount_cents)$q$);
select pg_temp.swap('public.invoice_reminders()',
  $q$format('$%s. Pay it to keep booking. The details are in the app.', to_char(r.total_cents / 100.0, 'FM999990.00'))$q$,
  $q$format('%s. Pay it to keep booking. The details are in the app.', public.money_txt(r.total_cents))$q$);
select pg_temp.swap('public.make_invoice(uuid,timestamp with time zone)',
  $q$format('Invoice %s: $%s', v_no, to_char(tot / 100.0, 'FM999990.00'))$q$, $q$format('Invoice %s: %s', v_no, public.money_txt(tot))$q$);
select pg_temp.swap('public.admin_payout_paid(bigint)',
  $q$format('$%s for %s. It can take a day to show in your account.', to_char(po.amount_cents / 100.0, 'FM999990.00'), t)$q$,
  $q$format('%s for %s. It can take a day to show in your account.', public.money_txt(po.amount_cents), t)$q$);

-- 6. No ", ." when the suburb is missing.
select pg_temp.swap('public.day_before_checks()',
  $q$format('%s at %s, %s. Confirm by %s or it goes back out.', coalesce(j.title, 'Your job'), public.local_time(j.start_at),
                 (select name from suburbs where id = j.suburb_id), public.local_time(dl))$q$,
  $q$concat_ws(', ', format('%s at %s', coalesce(j.title, 'Your job'), public.local_time(j.start_at)), (select name from suburbs where id = j.suburb_id))
                 || format('. Confirm by %s or it goes back out.', public.local_time(dl))$q$);
select pg_temp.swap('public.notify_new_job(jobs)',
  $q$format('%s. %s, %s.', coalesce(j.title, v_cat), v_sub,
          case when j.asap then case when j.trade then 'wanted today' else 'as soon as possible' end else to_char(j.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end),$q$,
  $q$format('%s. %s.', coalesce(j.title, v_cat), concat_ws(', ', v_sub,
          case when j.asap then case when j.trade then 'wanted today' else 'as soon as possible' end else to_char(j.start_at at time zone 'Australia/Brisbane', 'FMDy FMDD Mon, FMHH12:MI am') end)),$q$);

-- 7. update_eta: brackets only with a reason.
select pg_temp.swap('public.update_eta(uuid,timestamp with time zone,text)',
  $q$format('New arrival %s (%s). Accept it, or cancel for free.', public.local_time(p_new_at), btrim(p_reason))$q$,
  $q$format('New arrival %s%s. Accept it, or cancel for free.', public.local_time(p_new_at),
      case when btrim(coalesce(p_reason, '')) <> '' then ' (' || btrim(p_reason) || ')' else '' end)$q$);

-- 8. repeats_due: never show a raw error, body never null.
select pg_temp.swap('public.repeats_due()',
  $q$sqlerrm || '. Post it again from Home.'$q$, $q$'We couldn''t post it this time. Post it again from Home.'$q$);
select pg_temp.swap('public.repeats_due()',
  $q$who || ' Skip it if you don''t need it.'$q$, $q$concat_ws(' ', who, 'Skip it if you don''t need it.')$q$);
select pg_temp.swap('public.repeats_due()',
  $q$else public.first_name(r.worker_id) || ' has been asked first.' end$q$,
  $q$else coalesce(public.first_name(r.worker_id) || ' has been asked first.', 'Workers nearby have been told.') end$q$);
select pg_temp.swap('public.repeats_due()',
  $q$else public.first_name(r.worker_id) || ' is asked first.' end$q$,
  $q$else coalesce(public.first_name(r.worker_id) || ' is asked first.', 'Anyone nearby can take it.') end$q$);

-- 9. Closed-job wording.
select pg_temp.swap('public.close_unfilled_jobs()',
  $q$format('%s closed after 48 hours. Post it again any time.', coalesce(j.title, 'Your job'))$q$,
  $q$case when j.title is null then 'Your job closed after 48 hours. Post it again any time.' else format('Your job "%s" closed after 48 hours. Post it again any time.', j.title) end$q$);
select pg_temp.swap('public.quote_windows()',
  $q$coalesce(j.title, 'Your job') || ' closed because nobody was selected in time. Post it again any time.'$q$,
  $q$case when j.title is null then 'Your job closed after 48 hours. Post it again any time.' else format('Your job "%s" closed after 48 hours. Post it again any time.', j.title) end$q$);

-- 10. Staff reasons end with a full stop.
select pg_temp.swap('public.check_alerts()',
  $q$coalesce(n->>'reason', 'Tap to see why.')$q$,
  $q$coalesce(nullif(regexp_replace(btrim(n->>'reason'), '([^.!?])$', '\1.'), ''), 'Tap to see why.')$q$);
select pg_temp.swap('public.incident_alerts()',
  $q$coalesce(new.decision_note, 'We''ve made a decision. Tap to see it.')$q$,
  $q$coalesce(nullif(regexp_replace(btrim(new.decision_note), '([^.!?])$', '\1.'), ''), 'We''ve made a decision. Tap to see it.')$q$);

-- 11. Worker links the app knows.
select pg_temp.swap('public.admin_payout_paid(bigint)', $q$'/work/' || po.job_id$q$, $q$'/work'$q$);
select pg_temp.swap('public.pay_job_from_gift(uuid)', $q$'/work/' || j.id$q$, $q$'/work'$q$);
select pg_temp.swap('public.pay_job_from_gift(uuid)',
  $q$format('$%s of %s is paid by a Mahi Man gift card. We pay you on the Friday after it''s confirmed.', to_char(got / 100.0, 'FM999990.00'), coalesce(j.title, 'this job'))$q$,
  $q$format('%s of %s is paid by a Mahi Man gift card. We pay you on the Friday after it''s confirmed.', public.money_txt(got), coalesce(j.title, 'this job'))$q$);

-- 12. Wording.
select pg_temp.swap('public.mark_fee_paid(bigint)', $q$tell us in Get help if$q$, $q$tell us in Help if$q$);
select pg_temp.swap('public.gift_redeem(text)', $q$'Your %s gift is in their Mahi Man wallet.'$q$, $q$'Your %s gift is now credit on their account.'$q$);

-- 13. Business account links go home.
select pg_temp.swap('public.admin_business_paid(bigint)', $q$'/business/account'$q$, $q$'/'$q$);
select pg_temp.swap('public.admin_business_not_received(bigint)', $q$'/business/account'$q$, $q$'/'$q$);
select pg_temp.swap('public.business_add_staff(text)', $q$'/business/account'$q$, $q$'/'$q$);

-- Fee and booking-fee wording left in other messages.
select pg_temp.swap('public.offer_job(uuid,integer,integer,text,timestamp with time zone,text)',
  $q$'PAY_FEES: You owe % in Mahi Man fees. Pay it to keep taking jobs.'$q$, $q$'PAY_FEES: You have % to pay on your Mahi Man bill. Pay it to keep taking jobs.'$q$);
select pg_temp.swap('public.trade_claim_paid(bigint,text,date,text,text)',
  $q$case when o.kind = 'win' then 'Mahi Man fee'$q$, $q$case when o.kind = 'win' then 'Leads bill'$q$);
select pg_temp.swap('public.payment_receipt(text,text)', $q$'Booking fee credit'$q$, $q$'Mahi Man credit'$q$);
select pg_temp.swap('public.payment_receipt(text,text)', $q$then 'Booking fee' when$q$, $q$then 'Booking' when$q$);
select pg_temp.swap('public.unbill_job_fee(uuid)', $q$'Booking fee back: '$q$, $q$'Credit back: '$q$);
select pg_temp.swap('public.job_fee_on_insert()', $q$'Add a card for the booking fee'$q$, $q$'Add a card to book'$q$);
select pg_temp.swap('public.choose_offer(uuid,uuid)', $q$'Pay the booking fee first'$q$, $q$'Pay for this booking first'$q$);
