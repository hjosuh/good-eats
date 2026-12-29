-- people_you_may_know used to top itself up with random accounts, so someone new was told they "may know" people
-- they had never met. Now it returns foodies of your foodies only. When you share no one, it returns people who have
-- left public reviews instead, most reviews first, with how many so the app can say why they're there.
-- The new column changes the return type, which needs a drop. App versions already out ignore the extra column.
drop function public.people_you_may_know(integer);

create function public.people_you_may_know(p_limit integer default 12)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  mutual_count integer,
  mutual_names text[],
  review_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as uid
  ),
  -- anyone you already have a row with (foodies, or a request either way) is handled elsewhere
  linked as (
    select case when f.requester_id = me.uid then f.addressee_id else f.requester_id end as uid
    from public.friendships f
    join me on f.requester_id = me.uid or f.addressee_id = me.uid
  ),
  eligible as (
    select p.id, p.username, p.display_name, p.avatar_url
    from public.profiles p
    join me on me.uid is not null and p.id <> me.uid
    where p.username not like 'eater\_%'
      and not exists (select 1 from linked l where l.uid = p.id)
      and not public.is_blocked_with(p.id)
  ),
  edges as (
    select distinct m.uid as via, c.uid as cand
    from me
    cross join lateral private.circle_of(me.uid) as m(uid)
    cross join lateral private.circle_of(m.uid) as c(uid)
  ),
  mutuals as (
    select e.id, e.username, e.display_name, e.avatar_url,
      count(*)::integer as mutual_count,
      (array_agg(
        coalesce(nullif(vp.display_name, ''), vp.username)
        order by lower(coalesce(nullif(vp.display_name, ''), vp.username))
      ))[1:2] as mutual_names,
      0 as review_count
    from edges ed
    join eligible e on e.id = ed.cand
    join public.profiles vp on vp.id = ed.via
    group by e.id, e.username, e.display_name, e.avatar_url
  ),
  reviewers as (
    select e.id, e.username, e.display_name, e.avatar_url,
      0 as mutual_count,
      '{}'::text[] as mutual_names,
      count(*)::integer as review_count
    from eligible e
    join public.place_reviews rv on rv.user_id = e.id
    cross join me
    where not exists (select 1 from mutuals)
      -- a review you reported is hidden from you, so it doesn't count here either
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = me.uid and cr.target_type = 'review' and cr.target_id = rv.id
      )
    group by e.id, e.username, e.display_name, e.avatar_url
  )
  select s.id, s.username, s.display_name, s.avatar_url, s.mutual_count, s.mutual_names, s.review_count
  from (select * from mutuals union all select * from reviewers) s
  cross join me
  -- ties change order daily
  order by s.mutual_count desc, s.review_count desc, md5(s.id::text || me.uid::text || current_date::text)
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;

revoke execute on function public.people_you_may_know(integer) from public, anon;
grant execute on function public.people_you_may_know(integer) to authenticated;
