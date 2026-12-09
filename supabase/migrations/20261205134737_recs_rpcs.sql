-- Recs, part 3: the RPCs behind the recs tab, place pages, explore map, lists and recs.
--
-- Scores: avg_score is everyone on good eats, circle_score is just your foodies, my_score is yours.
-- Every function here runs with an empty search_path and is callable only by signed-in users.

create function private.circle_of(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when f.requester_id = p_user then f.addressee_id else f.requester_id end
  from public.friendships f
  where f.status = 'accepted'
    and (f.requester_id = p_user or f.addressee_id = p_user);
$$;

create function private.km_between(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 6371 * 2 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )));
$$;

create function private.place_stats(p_ids uuid[], p_me uuid)
returns table (
  place_id uuid,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with ids as (
    select distinct x as id from unnest(p_ids) as x where x is not null
  ),
  circle as (
    select c.uid from private.circle_of(p_me) as c(uid)
  ),
  wants as (
    select li.place_id
    from public.place_list_items li
    join public.place_lists l on l.id = li.list_id
    where l.owner_id = p_me and l.kind = 'want'
  )
  select
    i.id,
    round(avg(r.score), 1),
    count(r.place_id)::integer,
    round(avg(r.score) filter (where r.user_id in (select c.uid from circle c)), 1),
    (count(r.place_id) filter (where r.user_id in (select c.uid from circle c)))::integer,
    max(r.score) filter (where r.user_id = p_me),
    i.id in (select w.place_id from wants w),
    exists (
      select 1 from public.posts p
      where p.place_id = i.id and (p.local_hour >= 22 or p.local_hour < 4)
    )
  from ids i
  left join public.place_ratings r on r.place_id = i.id
  group by i.id;
$$;

create function private.want_list_id(p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid;
begin
  select l.id into lid from public.place_lists l where l.owner_id = p_user and l.kind = 'want';
  if lid is null then
    insert into public.place_lists (owner_id, kind, title, emoji, visibility)
    values (p_user, 'want', 'want to try', '🔖', 'foodies')
    on conflict (owner_id) where kind = 'want' do nothing
    returning id into lid;
    if lid is null then
      select l.id into lid from public.place_lists l where l.owner_id = p_user and l.kind = 'want';
    end if;
  end if;
  return lid;
end;
$$;

-- Rating a spot means you've been, so it comes off your want-to-try list.
create function private.clear_want_on_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.place_list_items i
  using public.place_lists l
  where l.id = i.list_id and l.owner_id = new.user_id and l.kind = 'want' and i.place_id = new.place_id;
  return null;
end;
$$;

revoke all on function private.circle_of(uuid) from public, anon, authenticated;
revoke all on function private.km_between(double precision, double precision, double precision, double precision)
  from public, anon, authenticated;
revoke all on function private.place_stats(uuid[], uuid) from public, anon, authenticated;
revoke all on function private.want_list_id(uuid) from public, anon, authenticated;
revoke all on function private.clear_want_on_rating() from public, anon, authenticated;

create trigger place_ratings_clear_want
  after insert on public.place_ratings
  for each row execute function private.clear_want_on_rating();

-- Find or create the place for an OpenStreetMap venue. New places are capped at 60 per person per hour.
create function public.upsert_place(
  p_source_id text,
  p_name text,
  p_lat double precision,
  p_lng double precision,
  p_address text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found_id uuid;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  select p.id into found_id from public.places p where p.source = 'osm' and p.source_id = p_source_id;
  if found_id is not null then
    return found_id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('upsert_place:' || me::text, 0));
  if (
    select count(*) from public.places p where p.created_by = me and p.created_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'slow down a little, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.places (source, source_id, name, address, lat, lng, created_by)
  values (
    'osm',
    p_source_id,
    left(btrim(p_name), 120),
    nullif(left(btrim(coalesce(p_address, '')), 200), ''),
    p_lat,
    p_lng,
    me
  )
  on conflict (source, source_id) do nothing
  returning id into found_id;

  if found_id is null then
    select p.id into found_id from public.places p where p.source = 'osm' and p.source_id = p_source_id;
  end if;
  return found_id;
end;
$$;

-- Score plus review in one go. Runs as the caller, so the usual RLS and review checks apply.
create function public.save_review(
  p_place uuid,
  p_score numeric,
  p_body text,
  p_photos text[],
  p_dishes text[] default '{}',
  p_price smallint default null,
  p_cuisine text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  review_id uuid;
begin
  insert into public.place_ratings (user_id, place_id, score)
  values (me, p_place, round(p_score, 1))
  on conflict (user_id, place_id) do update set score = excluded.score;

  insert into public.place_reviews (user_id, place_id, body, photos, dishes, price, cuisine)
  values (me, p_place, p_body, p_photos, coalesce(p_dishes, '{}'), p_price, p_cuisine::public.cuisine)
  on conflict (user_id, place_id) do update set
    body = excluded.body,
    photos = excluded.photos,
    dishes = excluded.dishes,
    price = excluded.price,
    cuisine = excluded.cuisine
  returning id into review_id;

  return review_id;
end;
$$;

create function public.place_scores(p_ids uuid[])
returns table (
  place_id uuid,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.place_stats(p_ids[1:200], (select auth.uid()));
$$;

-- Scores for search results that may not be places yet, keyed by OpenStreetMap id ("N123", "W456").
create function public.place_scores_by_ref(p_refs text[])
returns table (
  ref text,
  place_id uuid,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with known as (
    select p.id, p.source_id from public.places p
    where p.source = 'osm' and p.source_id = any (p_refs[1:200])
  )
  select k.source_id, s.place_id, s.avg_score, s.rating_count, s.circle_score, s.circle_count, s.my_score, s.want,
    s.late_night
  from known k
  join private.place_stats(array(select k2.id from known k2), (select auth.uid())) s on s.place_id = k.id;
$$;

create function public.place_detail(p_place uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  pl public.places%rowtype;
  circle uuid[];
begin
  select * into pl from public.places p where p.id = p_place;
  if not found then
    return null;
  end if;
  circle := array(select c.uid from private.circle_of(me) as c(uid));

  return jsonb_build_object(
    'place', jsonb_build_object(
      'id', pl.id, 'source_id', pl.source_id, 'name', pl.name, 'address', pl.address, 'lat', pl.lat, 'lng', pl.lng,
      'cuisine', pl.cuisine, 'price', pl.price
    ),
    'stats', (select to_jsonb(s) from private.place_stats(array[p_place], me) s),
    'my_history', coalesce((
      select jsonb_agg(jsonb_build_object('score', h.score, 'rated_at', h.rated_at) order by h.rated_at)
      from public.place_rating_history h
      where h.user_id = me and h.place_id = p_place
    ), '[]'::jsonb),
    'my_visits', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', v.id, 'food_path', v.food_path, 'eaten_on', v.eaten_on, 'created_at', v.created_at)
        order by v.created_at desc
      )
      from (
        select p.id, p.food_path, p.eaten_on, p.created_at
        from public.posts p
        where p.user_id = me and p.place_id = p_place
        order by p.created_at desc
        limit 24
      ) v
    ), '[]'::jsonb),
    'visit_count', (select count(*) from public.posts p where p.user_id = me and p.place_id = p_place),
    'plate_count', (select count(*) from public.posts p where p.place_id = p_place),
    'foodies', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', pr.id, 'username', pr.username, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url,
          'score', r.score
        )
        order by r.score desc, r.updated_at desc
      )
      from public.place_ratings r
      join public.profiles pr on pr.id = r.user_id
      where r.place_id = p_place and r.user_id = any (circle)
    ), '[]'::jsonb),
    'want_foodies', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', pr.id, 'username', pr.username, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url)
      )
      from public.place_list_items i
      join public.place_lists l on l.id = i.list_id
      join public.profiles pr on pr.id = l.owner_id
      where i.place_id = p_place and l.kind = 'want' and l.visibility <> 'private' and l.owner_id = any (circle)
    ), '[]'::jsonb),
    'dishes', coalesce((
      select jsonb_agg(jsonb_build_object('name', d.name, 'count', d.n) order by d.n desc, d.name)
      from (
        select x as name, count(*)::integer as n
        from public.place_reviews rv, unnest(rv.dishes) as x
        where rv.place_id = p_place
        group by x
        order by count(*) desc, x
        limit 8
      ) d
    ), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', v.id, 'user_id', v.user_id, 'body', v.body, 'photos', v.photos, 'dishes', v.dishes,
          'price', v.price, 'cuisine', v.cuisine, 'created_at', v.created_at, 'updated_at', v.updated_at,
          'score', v.score, 'mine', v.mine, 'foodie', v.foodie,
          'profile', jsonb_build_object(
            'username', v.username, 'display_name', v.display_name, 'avatar_url', v.avatar_url
          )
        )
        order by v.mine desc, v.foodie desc, v.created_at desc
      )
      from (
        select rv.*, rt.score, pr.username, pr.display_name, pr.avatar_url,
          rv.user_id = me as mine,
          rv.user_id = any (circle) as foodie
        from public.place_reviews rv
        join public.place_ratings rt on rt.user_id = rv.user_id and rt.place_id = rv.place_id
        join public.profiles pr on pr.id = rv.user_id
        where rv.place_id = p_place
        order by rv.user_id = me desc, rv.user_id = any (circle) desc, rv.created_at desc
        limit 50
      ) v
    ), '[]'::jsonb)
  );
end;
$$;

-- Rated (or want-to-try) spots inside a map box. West > east means the box crosses the antimeridian.
create function public.explore_places(
  p_south double precision,
  p_west double precision,
  p_north double precision,
  p_east double precision,
  p_cuisine text default null,
  p_price smallint default null,
  p_circle boolean default false,
  p_late_night boolean default false,
  p_want boolean default false,
  p_limit integer default 150
)
returns table (
  id uuid,
  name text,
  address text,
  lat double precision,
  lng double precision,
  cuisine text,
  price smallint,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with box as (
    select p.*
    from public.places p
    where p.lat between least(p_south, p_north) and greatest(p_south, p_north)
      and case
        when p_west <= p_east then p.lng between p_west and p_east
        else p.lng >= p_west or p.lng <= p_east
      end
  )
  select b.id, b.name, b.address, b.lat, b.lng, b.cuisine::text, b.price, s.avg_score, s.rating_count, s.circle_score,
    s.circle_count, s.my_score, s.want, s.late_night
  from box b
  join private.place_stats(array(select b2.id from box b2), (select auth.uid())) s on s.place_id = b.id
  where (s.rating_count > 0 or s.want)
    and (p_cuisine is null or b.cuisine::text = p_cuisine)
    and (p_price is null or b.price = p_price)
    and (not coalesce(p_circle, false) or s.circle_score >= 4.0)
    and (not coalesce(p_late_night, false) or s.late_night)
    and (not coalesce(p_want, false) or s.want)
  order by s.circle_count desc, s.rating_count desc, s.avg_score desc nulls last, b.name
  limit least(greatest(coalesce(p_limit, 150), 1), 300);
$$;

-- Spots with the most ratings, reviews, plates and list saves over the last 14 days, optionally near a point.
create function public.trending_places(
  p_lat double precision default null,
  p_lng double precision default null,
  p_km double precision default 40,
  p_limit integer default 10
)
returns table (
  id uuid,
  name text,
  address text,
  lat double precision,
  lng double precision,
  cuisine text,
  price smallint,
  heat integer,
  km double precision,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  my_score numeric,
  want boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with act as (
    select r.place_id, 1 as w from public.place_ratings r where r.updated_at > now() - interval '14 days'
    union all
    select rv.place_id, 2 from public.place_reviews rv where rv.created_at > now() - interval '14 days'
    union all
    select p.place_id, 1 from public.posts p where p.place_id is not null and p.created_at > now() - interval '14 days'
    union all
    select i.place_id, 1 from public.place_list_items i where i.created_at > now() - interval '14 days'
  ),
  hot as (
    select a.place_id, sum(a.w)::integer as heat from act a group by a.place_id
  ),
  near as (
    select p.*, h.heat,
      case
        when p_lat is null or p_lng is null then null
        else private.km_between(p_lat, p_lng, p.lat, p.lng)
      end as km
    from hot h
    join public.places p on p.id = h.place_id
  ),
  picked as (
    select n.*
    from near n
    where n.km is null or n.km <= greatest(coalesce(p_km, 40), 1)
    order by n.heat desc, n.km nulls last
    limit least(greatest(coalesce(p_limit, 10), 1), 30)
  )
  select n.id, n.name, n.address, n.lat, n.lng, n.cuisine::text, n.price, n.heat, n.km, s.avg_score, s.rating_count,
    s.circle_score, s.my_score, s.want
  from picked n
  join private.place_stats(array(select p2.id from picked p2), (select auth.uid())) s on s.place_id = n.id
  order by n.heat desc, n.km nulls last;
$$;

-- Your foodies' best-rated spots, with up to three of the foodies who rated each one.
create function public.circle_favorites(p_limit integer default 10)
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

-- How closely each foodie's scores track yours, over at least 3 shared spots. 100 means identical taste.
create function public.my_taste_matches()
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  match integer,
  overlap integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select r.place_id, r.score from public.place_ratings r where r.user_id = (select auth.uid())
  )
  select pr.id, pr.username, pr.display_name, pr.avatar_url,
    round(100 * (1 - avg(abs(r.score - m.score)) / 4))::integer as match,
    count(*)::integer as overlap
  from public.place_ratings r
  join mine m on m.place_id = r.place_id
  join public.profiles pr on pr.id = r.user_id
  where r.user_id in (select c.uid from private.circle_of((select auth.uid())) as c(uid))
  group by pr.id
  having count(*) >= 3
  order by match desc, overlap desc;
$$;

create function public.recent_reviews(p_limit integer default 10)
returns table (
  id uuid,
  place_id uuid,
  place_name text,
  place_address text,
  body text,
  photos text[],
  dishes text[],
  score numeric,
  created_at timestamptz,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  foodie boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select rv.id, rv.place_id, p.name, p.address, rv.body, rv.photos, rv.dishes, rt.score, rv.created_at, pr.id,
    pr.username, pr.display_name, pr.avatar_url,
    rv.user_id in (select c.uid from private.circle_of((select auth.uid())) as c(uid))
  from public.place_reviews rv
  join public.places p on p.id = rv.place_id
  join public.place_ratings rt on rt.user_id = rv.user_id and rt.place_id = rv.place_id
  join public.profiles pr on pr.id = rv.user_id
  order by rv.created_at desc
  limit least(greatest(coalesce(p_limit, 10), 1), 30);
$$;

-- Lists for the lists screen and the add-to-list sheet. Runs as the caller, so list RLS decides what's visible.
--   'mine'     lists you own or were invited to (want to try first)
--   'featured' lists picked by the good eats team
--   'foodies'  your foodies' shared lists
--   'user'     one person's visible lists (p_owner)
create function public.browse_lists(p_scope text, p_place uuid default null, p_owner uuid default null)
returns table (
  id uuid,
  owner_id uuid,
  kind text,
  title text,
  description text,
  emoji text,
  visibility text,
  featured boolean,
  featured_rank integer,
  updated_at timestamptz,
  item_count integer,
  cover_photo text,
  has_place boolean,
  is_member boolean,
  owner jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.owner_id, l.kind, l.title, l.description, l.emoji, l.visibility, l.featured, l.featured_rank,
    l.updated_at,
    (select count(*)::integer from public.place_list_items i where i.list_id = l.id),
    (
      select rv.photos[1]
      from public.place_list_items i
      join public.place_reviews rv on rv.place_id = i.place_id
      where i.list_id = l.id
      order by i.created_at desc, rv.created_at desc
      limit 1
    ),
    p_place is not null and exists (
      select 1 from public.place_list_items i where i.list_id = l.id and i.place_id = p_place
    ),
    exists (
      select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid())
    ),
    jsonb_build_object('id', pr.id, 'username', pr.username, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url)
  from public.place_lists l
  join public.profiles pr on pr.id = l.owner_id
  where case p_scope
    when 'mine' then
      l.owner_id = (select auth.uid())
      or exists (select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid()))
    when 'featured' then l.featured
    when 'foodies' then
      l.kind = 'custom'
      and l.owner_id <> (select auth.uid())
      and l.visibility <> 'private'
      and public.are_friends((select auth.uid()), l.owner_id)
    when 'user' then l.owner_id = p_owner
    else false
  end
  order by
    case when p_scope = 'mine' and l.kind = 'want' then 0 else 1 end,
    case when p_scope = 'featured' then l.featured_rank end nulls last,
    l.updated_at desc
  limit 100;
$$;

create function public.my_want_list()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return private.want_list_id((select auth.uid()));
end;
$$;

create function public.set_want(p_place uuid, p_want boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lid uuid;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.places p where p.id = p_place) then
    raise exception 'that spot doesn''t exist anymore' using errcode = 'P0002';
  end if;

  lid := private.want_list_id(me);
  if p_want then
    insert into public.place_list_items (list_id, place_id, added_by)
    values (lid, p_place, me)
    on conflict (list_id, place_id) do nothing;
  else
    delete from public.place_list_items i where i.list_id = lid and i.place_id = p_place;
  end if;
  return p_want;
end;
$$;

-- Send a spot to up to 20 foodies at once, at most 60 recs an hour.
create function public.send_place_rec(p_place uuid, p_recipients uuid[], p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  targets uuid[];
  place_name text;
  clean_note text := nullif(left(btrim(coalesce(p_note, '')), 140), '');
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_recipients), 0) = 0 then
    raise exception 'pick a foodie to send it to' using errcode = 'P0001';
  end if;
  if cardinality(p_recipients) > 20 then
    raise exception 'send to up to 20 foodies at a time' using errcode = 'P0001';
  end if;

  select p.name into place_name from public.places p where p.id = p_place;
  if place_name is null then
    raise exception 'that spot doesn''t exist anymore' using errcode = 'P0002';
  end if;

  select array_agg(distinct r) into targets
  from unnest(p_recipients) as r
  where r <> me and public.are_friends(me, r);
  if targets is null then
    raise exception 'you can only send recs to your foodies' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('send_place_rec:' || me::text, 0));
  if (
    select count(*) from public.place_recs pr where pr.sender_id = me and pr.created_at > now() - interval '1 hour'
  ) + cardinality(targets) > 60 then
    raise exception 'you''ve sent a lot of recs, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.place_recs (sender_id, recipient_id, place_id, note)
  select me, t, p_place, clean_note from unnest(targets) as t;

  begin
    perform private.send_push(
      targets,
      coalesce(private.display_name(me), 'a foodie') || ' sent you a rec 📍',
      lower(place_name) || coalesce(' · "' || lower(clean_note) || '"', ''),
      jsonb_build_object('url', '/place/' || p_place)
    );
  exception when others then
    raise warning 'send_place_rec push failed: %', sqlerrm;
  end;

  return cardinality(targets);
end;
$$;

create function public.mark_recs_seen()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.place_recs r set seen_at = now()
  where r.recipient_id = (select auth.uid()) and r.seen_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Admins feature any public custom list; rank orders the featured row (lowest first).
create function public.feature_list(p_list uuid, p_featured boolean, p_rank integer default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_app_admin() then
    raise exception 'only the good eats team can feature lists' using errcode = '42501';
  end if;
  update public.place_lists l
  set featured = p_featured, featured_rank = case when p_featured then p_rank end
  where l.id = p_list and l.kind = 'custom' and (l.visibility = 'public' or not p_featured);
  if not found then
    raise exception 'make the list public before featuring it' using errcode = 'P0001';
  end if;
  return p_featured;
end;
$$;

revoke all on function public.upsert_place(text, text, double precision, double precision, text) from public, anon;
revoke all on function public.save_review(uuid, numeric, text, text[], text[], smallint, text) from public, anon;
revoke all on function public.place_scores(uuid[]) from public, anon;
revoke all on function public.place_scores_by_ref(text[]) from public, anon;
revoke all on function public.place_detail(uuid) from public, anon;
revoke all on function public.explore_places(
  double precision, double precision, double precision, double precision, text, smallint, boolean, boolean, boolean,
  integer
) from public, anon;
revoke all on function public.trending_places(double precision, double precision, double precision, integer)
  from public, anon;
revoke all on function public.circle_favorites(integer) from public, anon;
revoke all on function public.my_taste_matches() from public, anon;
revoke all on function public.recent_reviews(integer) from public, anon;
revoke all on function public.browse_lists(text, uuid, uuid) from public, anon;
revoke all on function public.my_want_list() from public, anon;
revoke all on function public.set_want(uuid, boolean) from public, anon;
revoke all on function public.send_place_rec(uuid, uuid[], text) from public, anon;
revoke all on function public.mark_recs_seen() from public, anon;
revoke all on function public.feature_list(uuid, boolean, integer) from public, anon;

grant execute on function public.upsert_place(text, text, double precision, double precision, text) to authenticated;
grant execute on function public.save_review(uuid, numeric, text, text[], text[], smallint, text) to authenticated;
grant execute on function public.place_scores(uuid[]) to authenticated;
grant execute on function public.place_scores_by_ref(text[]) to authenticated;
grant execute on function public.place_detail(uuid) to authenticated;
grant execute on function public.explore_places(
  double precision, double precision, double precision, double precision, text, smallint, boolean, boolean, boolean,
  integer
) to authenticated;
grant execute on function public.trending_places(double precision, double precision, double precision, integer)
  to authenticated;
grant execute on function public.circle_favorites(integer) to authenticated;
grant execute on function public.my_taste_matches() to authenticated;
grant execute on function public.recent_reviews(integer) to authenticated;
grant execute on function public.browse_lists(text, uuid, uuid) to authenticated;
grant execute on function public.my_want_list() to authenticated;
grant execute on function public.set_want(uuid, boolean) to authenticated;
grant execute on function public.send_place_rec(uuid, uuid[], text) to authenticated;
grant execute on function public.mark_recs_seen() to authenticated;
grant execute on function public.feature_list(uuid, boolean, integer) to authenticated;
