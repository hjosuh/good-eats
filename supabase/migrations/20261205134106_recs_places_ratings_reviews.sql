-- Recs, part 1: restaurants people rate from 1.0 to 5.0, and reviews that always carry 2 to 6 photos.
--
-- Places come from OpenStreetMap (the same Photon search the post location picker uses) and are keyed by OSM id,
-- so everyone who picks "China Star" on Bridge St lands on one row. Rows are only created through
-- public.upsert_place (part 3).
--
-- Who sees what:
--   * places and reviews are readable by every signed-in foodie (reviews are public writing, like Yelp);
--   * a rating on its own is visible to its owner and their foodies; aggregates come from security-definer RPCs;
--   * score history is only visible to its owner.

create domain public.cuisine as text check (
  value in (
    'american', 'bakery', 'bbq', 'breakfast', 'burgers', 'cafe', 'chinese', 'dessert', 'french', 'greek',
    'indian', 'italian', 'japanese', 'korean', 'mediterranean', 'mexican', 'middle eastern', 'pizza', 'ramen',
    'seafood', 'sushi', 'thai', 'vegan', 'vietnamese', 'other'
  )
);

create table public.places (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'osm' check (source = 'osm'),
  source_id text not null check (source_id ~ '^[NWR][0-9]{1,20}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  address text check (address is null or char_length(btrim(address)) between 1 and 200),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- Most common cuisine and price among reviews, kept current by a trigger on place_reviews.
  cuisine public.cuisine,
  price smallint check (price between 1 and 4),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create index places_lat_lng_idx on public.places (lat, lng);
create index places_created_by_idx on public.places (created_by);

alter table public.places enable row level security;

create policy places_select_authenticated on public.places for select to authenticated using (true);

-- Plates remember the restaurant they were eaten at, and the poster's local hour for "late night grubby".
alter table public.posts
  add column place_id uuid references public.places (id) on delete set null,
  add column local_hour smallint check (local_hour between 0 and 23),
  add constraint posts_place_has_name check (place_id is null or location_name is not null);

create index posts_place_id_idx on public.posts (place_id) where place_id is not null;

create table public.place_ratings (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  score numeric(2, 1) not null check (score between 1.0 and 5.0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

create index place_ratings_place_idx on public.place_ratings (place_id);

alter table public.place_ratings enable row level security;

create policy place_ratings_select_own_or_foodies on public.place_ratings for select to authenticated
  using ((select auth.uid()) = user_id or public.are_friends((select auth.uid()), user_id));
create policy place_ratings_insert_own on public.place_ratings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy place_ratings_update_own on public.place_ratings for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy place_ratings_delete_own on public.place_ratings for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.place_rating_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  score numeric(2, 1) not null,
  rated_at timestamptz not null default now()
);

create index place_rating_history_user_place_idx on public.place_rating_history (user_id, place_id, rated_at);
create index place_rating_history_place_idx on public.place_rating_history (place_id);

alter table public.place_rating_history enable row level security;

create policy place_rating_history_select_own on public.place_rating_history for select to authenticated
  using ((select auth.uid()) = user_id);

create function private.touch_rating()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.place_id is distinct from old.place_id then
    raise exception 'a rating can''t move to another place' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger place_ratings_touch
  before update on public.place_ratings
  for each row execute function private.touch_rating();

create function private.track_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.place_rating_history (user_id, place_id, score) values (new.user_id, new.place_id, new.score);
  return null;
end;
$$;

revoke all on function private.track_rating() from public, anon, authenticated;

create trigger place_ratings_history_insert
  after insert on public.place_ratings
  for each row execute function private.track_rating();
create trigger place_ratings_history_update
  after update of score on public.place_ratings
  for each row when (old.score is distinct from new.score) execute function private.track_rating();

create table public.place_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  -- Paths in the public review-photos bucket: '<user id>/<uuid>.jpg'. Checked in full by private.check_review.
  photos text[] not null check (cardinality(photos) between 2 and 6),
  dishes text[] not null default '{}' check (cardinality(dishes) <= 5),
  price smallint check (price between 1 and 4),
  cuisine public.cuisine,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, place_id),
  -- A review always comes with a score; un-rating a place removes the review too.
  foreign key (user_id, place_id) references public.place_ratings (user_id, place_id) on delete cascade
);

create index place_reviews_place_idx on public.place_reviews (place_id, created_at desc);
create index place_reviews_created_idx on public.place_reviews (created_at desc);

alter table public.place_reviews enable row level security;

create policy place_reviews_select_authenticated on public.place_reviews for select to authenticated using (true);
create policy place_reviews_insert_own on public.place_reviews for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy place_reviews_update_own on public.place_reviews for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy place_reviews_delete_own on public.place_reviews for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Runs as the owner so it can confirm each photo really was uploaded to the reviewer's own folder.
create function private.check_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo text;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.place_id is distinct from old.place_id then
      raise exception 'a review can''t move to another place' using errcode = '23514';
    end if;
    new.updated_at := now();
  end if;

  new.body := btrim(new.body);

  if cardinality(new.photos) < 2 then
    raise exception 'add at least 2 photos to your review' using errcode = '23514';
  end if;
  if cardinality(new.photos) > 6 then
    raise exception 'a review can have up to 6 photos' using errcode = '23514';
  end if;
  if cardinality(new.photos) <> (select count(distinct p) from unnest(new.photos) p) then
    raise exception 'each review photo can only be used once' using errcode = '23514';
  end if;
  foreach photo in array new.photos loop
    if photo !~ ('^' || new.user_id::text || '/[a-f0-9-]{36}[.]jpg$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'review-photos' and o.name = photo) then
      raise exception 'a review photo didn''t finish uploading, try again' using errcode = '23514';
    end if;
  end loop;

  new.dishes := coalesce(
    (
      select array_agg(d order by first_seen)
      from (
        select lower(btrim(x)) as d, min(ord) as first_seen
        from unnest(new.dishes) with ordinality as t(x, ord)
        where nullif(btrim(x), '') is not null
        group by lower(btrim(x))
      ) cleaned
    ),
    '{}'
  );
  if exists (select 1 from unnest(new.dishes) d where char_length(d) > 40) then
    raise exception 'keep each dish under 40 characters' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.check_review() from public, anon, authenticated;

create trigger place_reviews_check
  before insert or update on public.place_reviews
  for each row execute function private.check_review();

create function private.refresh_place_tags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if tg_op = 'DELETE' then
    target := old.place_id;
  else
    target := new.place_id;
  end if;

  update public.places pl
  set
    cuisine = (
      select mode() within group (order by r.cuisine)
      from public.place_reviews r
      where r.place_id = target and r.cuisine is not null
    ),
    price = (
      select mode() within group (order by r.price)
      from public.place_reviews r
      where r.place_id = target and r.price is not null
    )
  where pl.id = target;
  return null;
end;
$$;

revoke all on function private.refresh_place_tags() from public, anon, authenticated;

create trigger place_reviews_refresh_tags
  after insert or update of cuisine, price or delete on public.place_reviews
  for each row execute function private.refresh_place_tags();

-- Review photos are public (like avatars) so reviews load without signed URLs. Owners write their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 5242880, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy review_photos_read_own on storage.objects for select to authenticated
  using (
    bucket_id = 'review-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy review_photos_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'review-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[a-f0-9-]{36}[.]jpg$'
  );
create policy review_photos_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'review-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
