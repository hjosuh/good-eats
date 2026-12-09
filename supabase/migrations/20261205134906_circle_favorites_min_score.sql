-- "Circle loves" should only surface spots your foodies actually liked.
create or replace function public.circle_favorites(p_limit integer default 10)
returns table (
  id uuid,
  name text,
  address text,
  lat double precision,
  lng double precision,
  cuisine text,
  price smallint,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  foodies jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with circle as (
    select c.uid from private.circle_of((select auth.uid())) as c(uid)
  ),
  fav as (
    select r.place_id, round(avg(r.score), 1) as circle_score, count(*)::integer as circle_count
    from public.place_ratings r
    where r.user_id in (select c.uid from circle c)
    group by r.place_id
    having avg(r.score) >= 3.5
    order by round(avg(r.score), 1) desc, count(*) desc
    limit least(greatest(coalesce(p_limit, 10), 1), 30)
  )
  select p.id, p.name, p.address, p.lat, p.lng, p.cuisine::text, p.price, f.circle_score, f.circle_count, s.my_score,
    s.want,
    (
      select jsonb_agg(
        jsonb_build_object('id', t.id, 'username', t.username, 'display_name', t.display_name, 'avatar_url', t.avatar_url)
      )
      from (
        select pr.id, pr.username, pr.display_name, pr.avatar_url
        from public.place_ratings r
        join public.profiles pr on pr.id = r.user_id
        where r.place_id = p.id and r.user_id in (select c.uid from circle c)
        order by r.score desc, r.updated_at desc
        limit 3
      ) t
    )
  from fav f
  join public.places p on p.id = f.place_id
  join private.place_stats(array(select f2.place_id from fav f2), (select auth.uid())) s on s.place_id = p.id
  order by f.circle_score desc, f.circle_count desc;
$$;
