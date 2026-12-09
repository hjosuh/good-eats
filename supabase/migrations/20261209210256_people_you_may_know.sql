-- "people you may know" for the circle tab: foodies of your foodies (with up to two mutual
-- names), topped up with a daily-rotating mix of other onboarded eaters so new users always
-- see someone to add. Friendships are only readable by the two people in them, so this runs
-- as definer and leans on private.circle_of, which already drops blocked pairs.
create or replace function public.people_you_may_know(p_limit integer default 12)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  mutual_count integer,
  mutual_names text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as uid
  ),
  lim as (
    select least(greatest(coalesce(p_limit, 12), 1), 30) as n
  ),
  mine as (
    select c.uid from me cross join lateral private.circle_of(me.uid) as c(uid)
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
    from mine m
    cross join lateral private.circle_of(m.uid) as c(uid)
  ),
  mutuals as (
    select e.id, e.username, e.display_name, e.avatar_url,
      count(*)::integer as mutual_count,
      (array_agg(
        coalesce(nullif(vp.display_name, ''), vp.username)
        order by lower(coalesce(nullif(vp.display_name, ''), vp.username))
      ))[1:2] as mutual_names
    from edges ed
    join eligible e on e.id = ed.cand
    join public.profiles vp on vp.id = ed.via
    group by e.id, e.username, e.display_name, e.avatar_url
  ),
  ranked_mutuals as (
    select mu.*,
      row_number() over (
        order by mu.mutual_count desc, md5(mu.id::text || me.uid::text || current_date::text)
      ) as rn
    from mutuals mu cross join me
  ),
  randoms as (
    select e.id, e.username, e.display_name, e.avatar_url,
      0 as mutual_count,
      '{}'::text[] as mutual_names,
      row_number() over (
        order by
          (exists (
            select 1 from public.posts po
            where po.user_id = e.id and po.created_at > now() - interval '30 days'
          ) or exists (
            select 1 from public.place_ratings pr where pr.user_id = e.id
          )) desc,
          md5(e.id::text || me.uid::text || current_date::text)
      ) as rn
    from eligible e cross join me
    where not exists (select 1 from mutuals mu where mu.id = e.id)
  ),
  -- keep about a quarter of the slots for fresh faces, but give them all to mutuals if no one else is left
  take as (
    select least(
      (select count(*) from ranked_mutuals),
      lim.n - least((select count(*) from randoms), lim.n / 4)
    ) as mutual_slots,
    lim.n
    from lim
  )
  select s.id, s.username, s.display_name, s.avatar_url, s.mutual_count, s.mutual_names
  from (
    select rm.id, rm.username, rm.display_name, rm.avatar_url, rm.mutual_count, rm.mutual_names, 0 as grp, rm.rn
    from ranked_mutuals rm, take t
    where rm.rn <= t.mutual_slots
    union all
    select r.id, r.username, r.display_name, r.avatar_url, r.mutual_count, r.mutual_names, 1 as grp, r.rn
    from randoms r, take t
    where r.rn <= t.n - t.mutual_slots
  ) s
  order by s.grp, s.rn;
$$;

revoke execute on function public.people_you_may_know(integer) from public, anon;
grant execute on function public.people_you_may_know(integer) to authenticated;
