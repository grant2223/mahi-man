-- "Raise budget" and "Repost for later" on a helping-hand job whose replies had closed said "Workers have been told",
-- but replies stayed closed, so no worker could reply. Both now open a fresh reply window from now (the same length
-- as when it was posted) before workers are told. Jobs still open keep their window.
-- Edited in place from the live definitions, so nothing else in them changes.

do $$
declare d text; n text; f text;
  reopen constant text := E'  if j.quote_cap is not null and j.closes_at is not null and j.closes_at <= now() then\n'
    || E'    update jobs set closes_at = public.reply_window_end(j, now()), decide_by = public.reply_window_end(j, now()) + interval ''48 hours''\n'
    || E'     where id = p_job returning * into j;\n'
    || E'  end if;\n'
    || E'  perform public.notify_new_job(j);\n';
begin
  foreach f in array array['public.raise_job_price(uuid,integer)', 'public.set_job_time(uuid,timestamp with time zone)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if (length(d) - length(replace(d, E'  perform public.notify_new_job(j);\n', ''))) / length(E'  perform public.notify_new_job(j);\n') <> 1 then
      raise exception '%: notify line not found once', f;
    end if;
    n := replace(d, E'  perform public.notify_new_job(j);\n', reopen);
    execute n;
  end loop;
end $$;
