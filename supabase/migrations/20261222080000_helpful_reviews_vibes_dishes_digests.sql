-- Helpful reviews first, reviewer helpful counts, vibe tags on reviews and spots, a dish on each plate, the daily
-- "your reviews were helpful" push, the Sunday weekly digest, a 7-day cap on late plates unlocking a day, and no
-- table grants for signed-out users.

-- ---------------------------------------------------------------------------------------------------------------
-- Push kinds: votes on your reviews, the weekly digest, and plans & polls each get their own switch.
alter table public.notification_prefs add column if not exists reviews boolean not null default true;
alter table public.notification_prefs add column if not exists digest boolean not null default true;
alter table public.notification_prefs add column if not exists plans boolean not null default true;

create or replace function private.send_push_to(
  p_user_ids uuid[], p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted uuid[];
begin
  if p_kind not in ('posts', 'nudges', 'responses', 'recs', 'circle', 'reviews', 'digest', 'plans') then
    raise exception 'unknown notification kind: %', p_kind;
  end if;

  wanted := array(
    select x.uid
    from unnest(p_user_ids) as x(uid)
    where not exists (
      select 1 from public.notification_prefs np
      where np.user_id = x.uid
        and not case p_kind
          when 'posts' then np.posts
          when 'nudges' then np.nudges
          when 'responses' then np.responses
          when 'circle' then np.circle
          when 'reviews' then np.reviews
          when 'digest' then np.digest
          when 'plans' then np.plans
          else np.recs
        end
    )
  );

  if cardinality(wanted) = 0 then
    return;
  end if;

  perform private.send_push(wanted, p_title, p_body, p_data);
end;
$$;
revoke all on function private.send_push_to(uuid[], text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Vibes: what a spot is good for, picked on a review (up to 5) and rolled up onto the spot (its 6 most picked).
alter table public.place_reviews add column if not exists vibes text[] not null default '{}';
alter table public.place_reviews drop constraint if exists place_reviews_vibes_check;
alter table public.place_reviews add constraint place_reviews_vibes_check
  check (
    cardinality(vibes) <= 5
    and vibes <@ array[
      'vegetarian', 'vegan', 'gluten_free', 'halal', 'kosher', 'date_night', 'groups', 'outdoor', 'quick_bite',
      'cozy', 'good_value', 'kid_friendly', 'cocktails', 'coffee_work'
    ]::text[]
  );

alter table public.places add column if not exists vibes text[] not null default '{}';

create or replace function private.refresh_place_vibes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid := coalesce(new.place_id, old.place_id);
begin
  update public.places p
  set vibes = coalesce((
    select array_agg(v order by n desc, v)
    from (
      select v, count(*) as n
      from public.place_reviews rv, unnest(rv.vibes) as v
      where rv.place_id = target
      group by v
      order by count(*) desc, v
      limit 6
    ) top
  ), '{}')
  where p.id = target;
  return null;
end;
$$;
revoke all on function private.refresh_place_vibes() from public, anon, authenticated;

drop trigger if exists place_reviews_refresh_vibes on public.place_reviews;
create trigger place_reviews_refresh_vibes
  after insert or update of vibes or delete on public.place_reviews
  for each row execute function private.refresh_place_vibes();

-- ---------------------------------------------------------------------------------------------------------------
-- The dish on a plate ("what did you get?"), which also feeds a spot's "what to order".
alter table public.posts add column if not exists dish text;
alter table public.posts drop constraint if exists posts_dish_length;
alter table public.posts add constraint posts_dish_length
  check (dish is null or char_length(btrim(dish)) between 1 and 40);

-- ---------------------------------------------------------------------------------------------------------------
-- A spot's page: reviews come most helpful first (after your own), each with its vibes and helpful count; "what to
-- order" counts review dishes and plate dishes. A plate's dish counts only when it's yours or a foodie's, or when at
-- least two different people named it, so a stranger's private plate never shows up on its own.
create or replace function public.place_detail(p_place uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      'cuisine', pl.cuisine, 'price', pl.price, 'vibes', pl.vibes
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
        select m.name, count(*)::integer as n
        from (
          select lower(btrim(x)) as name, rv.user_id
          from public.place_reviews rv, unnest(rv.dishes) as x
          where rv.place_id = p_place and not public.is_blocked_with(rv.user_id)
          union all
          select lower(btrim(p.dish)), p.user_id
          from public.posts p
          where p.place_id = p_place and p.dish is not null and not public.is_blocked_with(p.user_id)
        ) m
        group by m.name
        having bool_or(m.user_id = me or m.user_id = any (circle)) or count(distinct m.user_id) >= 2
        order by count(*) desc, m.name
        limit 8
      ) d
    ), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', v.id, 'user_id', v.user_id, 'body', v.body, 'photos', v.photos, 'dishes', v.dishes,
          'vibes', v.vibes, 'price', v.price, 'cuisine', v.cuisine, 'created_at', v.created_at,
          'updated_at', v.updated_at, 'score', v.score, 'mine', v.mine, 'foodie', v.foodie,
          'ups', v.ups, 'downs', v.downs,
          'profile', jsonb_build_object(
            'username', v.username, 'display_name', v.display_name, 'avatar_url', v.avatar_url
          )
        )
        order by v.mine desc, v.ups - v.downs desc, v.foodie desc, v.created_at desc
      )
      from (
        select rv.*, rt.score, pr.username, pr.display_name, pr.avatar_url,
          rv.user_id = me as mine,
          rv.user_id = any (circle) as foodie,
          (select count(*) from public.review_votes rvv where rvv.review_id = rv.id and rvv.vote = 1)::integer as ups,
          (select count(*) from public.review_votes rvv where rvv.review_id = rv.id and rvv.vote = -1)::integer as downs
        from public.place_reviews rv
        join public.place_ratings rt on rt.user_id = rv.user_id and rt.place_id = rv.place_id
        join public.profiles pr on pr.id = rv.user_id
        where rv.place_id = p_place
          and not public.is_blocked_with(rv.user_id)
          and not exists (
            select 1 from public.content_reports cr
            where cr.reporter_id = me and cr.target_type = 'review' and cr.target_id = rv.id
          )
        order by rv.user_id = me desc,
          (select coalesce(sum(rvv.vote), 0) from public.review_votes rvv where rvv.review_id = rv.id) desc,
          rv.user_id = any (circle) desc, rv.created_at desc
        limit 50
      ) v
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- A reviewer's helpful count (thumbs up on all their reviews) and the top-reviewer badge at 10.
create or replace function public.reviewer_stats(p_user uuid)
returns table (reviews integer, helpful integer, top_reviewer boolean)
language sql stable security definer set search_path = '' as $$
  select count(distinct rv.id)::integer,
    count(v.*) filter (where v.vote = 1)::integer,
    count(v.*) filter (where v.vote = 1) >= 10
  from public.place_reviews rv
  left join public.review_votes v on v.review_id = rv.id
  where rv.user_id = p_user and not public.is_blocked_with(p_user);
$$;
revoke execute on function public.reviewer_stats(uuid) from public, anon;
grant execute on function public.reviewer_stats(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- The explore map can filter by vibe, and its pins carry the spot's vibes.
drop function if exists public.explore_places(
  double precision, double precision, double precision, double precision, text, smallint, boolean, boolean, boolean,
  integer
);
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
  p_limit integer default 150,
  p_vibe text default null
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
  late_night boolean,
  vibes text[]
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
    s.circle_count, s.my_score, s.want, s.late_night, b.vibes
  from box b
  join private.place_stats(array(select b2.id from box b2), (select auth.uid())) s on s.place_id = b.id
  where (s.rating_count > 0 or s.want)
    and (p_cuisine is null or b.cuisine::text = p_cuisine)
    and (p_price is null or b.price = p_price)
    and (not coalesce(p_circle, false) or s.circle_score >= 4.0)
    and (not coalesce(p_late_night, false) or s.late_night)
    and (not coalesce(p_want, false) or s.want)
    and (p_vibe is null or p_vibe = any (b.vibes))
  order by s.circle_count desc, s.rating_count desc, s.avg_score desc nulls last, b.name
  limit least(greatest(coalesce(p_limit, 150), 1), 300);
$$;
revoke all on function public.explore_places(
  double precision, double precision, double precision, double precision, text, smallint, boolean, boolean, boolean,
  integer, text
) from public, anon;
grant execute on function public.explore_places(
  double precision, double precision, double precision, double precision, text, smallint, boolean, boolean, boolean,
  integer, text
) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- A plate logged late only unlocks its day's foodie plates when it was logged within 7 days of that day.
create or replace function public.has_posted_today(d date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.posts p
    where p.user_id = (select auth.uid())
      and p.eaten_on = d
      and (not coalesce(p.backdated, false) or p.created_at < (d + 8)::timestamptz)
  );
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Once a day: "5 people found your reviews helpful 👍", counting thumbs up since the last one.
create table if not exists private.vote_digests (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  sent_through timestamptz not null
);

create or replace function private.send_review_vote_digests()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  now_ts timestamptz := now();
begin
  for r in
    select rv.user_id as author, count(*)::integer as ups,
      (array_agg(p.name order by v.updated_at desc))[1] as place_name
    from public.review_votes v
    join public.place_reviews rv on rv.id = v.review_id
    join public.places p on p.id = rv.place_id
    left join private.vote_digests d on d.user_id = rv.user_id
    where v.vote = 1
      and v.updated_at > coalesce(d.sent_through, now_ts - interval '1 day')
      and v.updated_at <= now_ts
    group by rv.user_id
  loop
    perform private.send_push_to(
      array[r.author],
      'reviews',
      case when r.ups = 1 then 'someone found your review helpful 👍'
        else r.ups || ' people found your reviews helpful 👍' end,
      'like your review of ' || lower(r.place_name),
      jsonb_build_object('url', '/profile')
    );
    insert into private.vote_digests (user_id, sent_through) values (r.author, now_ts)
    on conflict (user_id) do update set sent_through = excluded.sent_through;
  end loop;
end;
$$;
revoke all on function private.send_review_vote_digests() from public, anon, authenticated;

-- Sundays: "your week in food 🍽️ · your circle posted 23 plates · top spot: joe's pizza (4.8)".
create or replace function private.send_weekly_digests()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    with people as (
      select distinct t.user_id from public.push_tokens t
    ),
    week as (
      select u.user_id,
        (
          select count(*) from public.posts p
          where p.user_id in (select c.uid from private.circle_of(u.user_id) as c(uid))
            and p.eaten_on > current_date - 7
        )::integer as plates,
        (
          select pl.name || ' (' || to_char(avg(rt.score), 'FM9.0') || ')'
          from public.place_ratings rt
          join public.places pl on pl.id = rt.place_id
          where rt.user_id in (select c.uid from private.circle_of(u.user_id) as c(uid))
            and rt.updated_at > now() - interval '7 days'
          group by pl.id, pl.name
          having avg(rt.score) >= 4
          order by count(*) desc, avg(rt.score) desc
          limit 1
        ) as top_spot
      from people u
    )
    select * from week where plates > 0 or top_spot is not null
  loop
    perform private.send_push_to(
      array[r.user_id],
      'digest',
      'your week in food 🍽️',
      concat_ws(' · ',
        case when r.plates > 0 then 'your circle posted ' || r.plates || case when r.plates = 1 then ' plate' else ' plates' end end,
        case when r.top_spot is not null then 'top spot: ' || lower(r.top_spot) end
      ),
      jsonb_build_object('url', '/recs')
    );
  end loop;
end;
$$;
revoke all on function private.send_weekly_digests() from public, anon, authenticated;

-- Scheduled with pg_cron where it exists (Supabase); local test databases skip this.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- 23:00 UTC is early evening in the US.
    execute $c$select cron.schedule('review-vote-digest', '0 23 * * *', 'select private.send_review_vote_digests()')$c$;
    -- Sundays 16:00 UTC is late morning in the US.
    execute $c$select cron.schedule('weekly-digest', '0 16 * * 0', 'select private.send_weekly_digests()')$c$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Signed-out callers have no business with any table: row-level security already returns nothing to them, and
-- this takes their grants away as a second lock.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
