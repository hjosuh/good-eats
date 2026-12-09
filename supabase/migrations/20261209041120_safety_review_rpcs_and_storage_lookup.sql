-- Reviews come through SECURITY DEFINER functions, so filter them there too.
create or replace function public.recent_reviews(p_limit integer default 10)
returns table(
  id uuid, place_id uuid, place_name text, place_address text, body text, photos text[], dishes text[],
  score numeric, created_at timestamptz, user_id uuid, username text, display_name text, avatar_url text,
  foodie boolean
)
language sql stable security definer set search_path = '' as $$
  select rv.id, rv.place_id, p.name, p.address, rv.body, rv.photos, rv.dishes, rt.score, rv.created_at, pr.id,
    pr.username, pr.display_name, pr.avatar_url,
    rv.user_id in (select c.uid from private.circle_of((select auth.uid())) as c(uid))
  from public.place_reviews rv
  join public.places p on p.id = rv.place_id
  join public.place_ratings rt on rt.user_id = rv.user_id and rt.place_id = rv.place_id
  join public.profiles pr on pr.id = rv.user_id
  where not public.is_blocked_with(rv.user_id)
    and not exists (
      select 1 from public.content_reports cr
      where cr.reporter_id = (select auth.uid()) and cr.target_type = 'review' and cr.target_id = rv.id
    )
  order by rv.created_at desc
  limit least(greatest(coalesce(p_limit, 10), 1), 30);
$$;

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
        where rv.place_id = p_place and not public.is_blocked_with(rv.user_id)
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
          and not public.is_blocked_with(rv.user_id)
          and not exists (
            select 1 from public.content_reports cr
            where cr.reporter_id = me and cr.target_type = 'review' and cr.target_id = rv.id
          )
        order by rv.user_id = me desc, rv.user_id = any (circle) desc, rv.created_at desc
        limit 50
      ) v
    ), '[]'::jsonb)
  );
end;
$$;

-- Every stored file that belongs to p_user, plus reaction selfies others left on p_user's plates.
-- Only the delete-account Edge Function (service role) may call this.
create or replace function public.account_storage_objects(p_user uuid)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id in ('food-posts', 'post-reactions', 'avatars', 'review-photos')
    and (storage.foldername(o.name))[1] = p_user::text
  union
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id = 'post-reactions'
    and (storage.foldername(o.name))[2] in (select p.id::text from public.posts p where p.user_id = p_user);
$$;

revoke execute on function public.account_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.account_storage_objects(uuid) to service_role;
