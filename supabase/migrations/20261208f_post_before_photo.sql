-- A new customer could never post: create_job refused anyone without a profile photo ("Add your photo first"), but the
-- rebuilt posting asks for the photo and the ID check on the Your job is posted screen, after the job is live.
-- Only that check goes. The ID rule (verify within verify_within_hours of signing up) stays as it was.
do $$
declare def text := pg_get_functiondef('public.create_job'::regproc);
        line text := E'  if coalesce(me.photo_path, '''') = '''' then raise exception ''Add your photo first, so workers know who they''''re meeting''; end if;\n';
begin
  if position(line in def) = 0 then raise exception 'create_job photo check not found'; end if;
  execute replace(def, line, '');
end $$;
