-- A plate push ("maya just ate") links to /post/<id>, but foodies only see each other's plates once
-- they've posted for that day, so the row is hidden by RLS. This tells the app whose plate it is and
-- which day it's for, so it can say "post to see maya's plate" instead of "this plate isn't here".
-- Only for the author's foodies (are_friends also excludes blocks), never for plates you reported,
-- and only profile fields every signed-in user can already read plus the day the push announced.
create or replace function public.locked_plate(p_post uuid)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  eaten_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, pr.username, pr.display_name, pr.avatar_url, p.eaten_on
  from public.posts p
  join public.profiles pr on pr.id = p.user_id
  where p.id = p_post
    and p.user_id <> (select auth.uid())
    and public.are_friends((select auth.uid()), p.user_id)
    and not exists (
      select 1
      from public.content_reports cr
      where cr.reporter_id = (select auth.uid())
        and cr.target_type = 'post'
        and cr.target_id = p.id
    );
$$;

revoke execute on function public.locked_plate(uuid) from public, anon;
grant execute on function public.locked_plate(uuid) to authenticated;
