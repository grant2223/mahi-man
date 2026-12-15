-- What workers wrote about a customer, for a worker deciding on their job (Grant, 16 Dec): the latest written reviews,
-- best first, only those already revealed to both sides. First name, the job and when; nothing else about the worker.
create or replace function public.customer_reviews(p_customer uuid, p_limit integer default 5)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(x order by (x->>'at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'comment', r.comment,
      'who', split_part(pr.full_name, ' ', 1),
      'photo', pr.photo_path,
      'job', j.title,
      'score', coalesce((select round(avg(v::numeric), 1) from jsonb_each_text(r.scores) e(k, v) where v ~ '^[0-9.]+$'), r.rating),
      'at', r.created_at) x
    from reviews r join profiles pr on pr.id = r.from_id join jobs j on j.id = r.job_id
    where r.to_id = p_customer and j.customer_id = p_customer
      and nullif(trim(r.comment), '') is not null
      and public.review_revealed(r.job_id, r.from_id, r.to_id, r.created_at)
    order by r.created_at desc
    limit least(greatest(p_limit, 1), 10)
  ) t;
$$;
revoke execute on function public.customer_reviews(uuid, integer) from public, anon;
grant execute on function public.customer_reviews(uuid, integer) to authenticated;
