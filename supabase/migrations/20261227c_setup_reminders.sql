-- One reminder to workers who signed up but can't work yet: no photo, no name, or ID not checked.
-- Push and email, each told the one thing they're missing. Sent once 1.0.7 is live (Grant, 27 Dec 2026).
-- p_send false lists who would get what without sending anything.
create or replace function public.send_setup_reminders(p_send boolean default false)
returns table(user_id uuid, title text, body text, email text)
language plpgsql security definer set search_path = public as $$
declare r record; t text; b text;
begin
  for r in
    select p.id, coalesce(trim(p.first_name), '') <> '' as named, p.photo_path is not null as photo, p.id_status
    from profiles p join workers w on w.id = p.id
    where p.is_worker and not coalesce(p.is_test, false) and not coalesce(p.is_admin, false)
      and not coalesce(p.suspended, false) and not coalesce(w.suspended, false)
      and (coalesce(trim(p.first_name), '') = '' or p.photo_path is null or coalesce(p.id_status, 'none') in ('none', 'retake'))
  loop
    if not r.named or not r.photo then
      t := 'Add your photo to start getting jobs';
      b := case when coalesce(r.id_status, 'none') = 'verified' then 'Customers see your face before they pick you. It takes a minute.'
           else 'Add your name and photo, then check your ID. Customers see your face before they pick you.' end;
    elsif r.id_status = 'retake' then
      t := 'Retake your ID photo';
      b := 'We couldn''t read the last one. Take it again and you can start getting jobs.';
    else
      t := 'Check your ID to start getting jobs';
      b := 'It takes two minutes. Once it''s checked you can go online and take jobs.';
    end if;
    user_id := r.id; title := t; body := b; email := public.email_of(r.id);
    if p_send then
      perform public.notify(r.id, t, b, '/work', null, '{}'::jsonb);
      if email is not null then
        insert into email_queue(to_email, kind, data) values (email, 'alert',
          jsonb_build_object('eyebrow', 'Finish setting up', 'title', t, 'body', b, 'url', '/work'));
      end if;
    end if;
    return next;
  end loop;
end $$;

revoke all on function public.send_setup_reminders(boolean) from public, anon, authenticated;
