-- Good Eats v1 schema
create extension if not exists "pgcrypto";

create type public.friendship_status as enum ('pending', 'accepted', 'blocked');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_username_unique unique (username)
);

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_pair_unique unique (requester_id, addressee_id)
);

create table public.daily_windows (
  id uuid primary key default gen_random_uuid(),
  window_date date not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint daily_windows_date_unique unique (window_date),
  constraint daily_windows_range check (closes_at > opens_at)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  window_date date not null,
  food_path text not null,
  selfie_path text,
  caption text,
  created_at timestamptz not null default now(),
  constraint posts_caption_length check (caption is null or char_length(caption) <= 140),
  constraint posts_user_day_unique unique (user_id, window_date)
);

create index friendships_requester_idx on public.friendships (requester_id);
create index friendships_addressee_idx on public.friendships (addressee_id);
create index friendships_status_idx on public.friendships (status);
create index posts_user_id_idx on public.posts (user_id);
create index posts_window_date_idx on public.posts (window_date);
create index posts_created_at_idx on public.posts (created_at desc);

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.daily_windows enable row level security;
alter table public.posts enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select on public.daily_windows to authenticated, anon;
grant insert, update on public.daily_windows to authenticated;
grant select, insert, update, delete on public.posts to authenticated;

-- Helper: accepted friendship between two users
create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a)
      )
  );
$$;

revoke all on function public.are_friends(uuid, uuid) from public;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- Helper: has the caller posted for a given day?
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
      and p.window_date = d
  );
$$;

revoke all on function public.has_posted_today(date) from public;
grant execute on function public.has_posted_today(date) to authenticated;

-- Ensure ordered friendship pair helper for inserts (lower uuid first conceptually handled in app)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(
      nullif(lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-z0-9_]', '', 'g')), ''),
      'eater_' || substr(replace(new.id::text, '-', ''), 1, 8)
    ),
    coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'username', 'New Eater')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles policies
create policy "profiles_select_authenticated"
  on public.profiles for select to authenticated
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Friendships policies
create policy "friendships_select_involved"
  on public.friendships for select to authenticated
  using (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  );

create policy "friendships_insert_as_requester"
  on public.friendships for insert to authenticated
  with check (
    (select auth.uid()) = requester_id
    and status = 'pending'
  );

create policy "friendships_update_involved"
  on public.friendships for update to authenticated
  using (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  )
  with check (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  );

create policy "friendships_delete_involved"
  on public.friendships for delete to authenticated
  using (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  );

-- Daily windows: readable by all authenticated; insert allowed for ensure-window flow
create policy "daily_windows_select_all"
  on public.daily_windows for select to authenticated
  using (true);

create policy "daily_windows_insert_authenticated"
  on public.daily_windows for insert to authenticated
  with check (true);

-- Posts policies
create policy "posts_select_own"
  on public.posts for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "posts_select_friends_after_own_post"
  on public.posts for select to authenticated
  using (
    (select auth.uid()) <> user_id
    and public.are_friends((select auth.uid()), user_id)
    and public.has_posted_today(window_date)
  );

create policy "posts_insert_own"
  on public.posts for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "posts_update_own"
  on public.posts for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "posts_delete_own"
  on public.posts for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Storage bucket for food posts (private)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'food-posts',
  'food-posts',
  false,
  10485760,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

-- Storage policies: path = {user_id}/{date}/food.jpg|selfie.jpg
create policy "food_posts_select_own_or_friends"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'food-posts'
    and (
      (select auth.uid())::text = (storage.foldername(name))[1]
      or (
        public.are_friends((select auth.uid()), ((storage.foldername(name))[1])::uuid)
        and public.has_posted_today(((storage.foldername(name))[2])::date)
      )
    )
  );

create policy "food_posts_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'food-posts'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "food_posts_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'food-posts'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'food-posts'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "food_posts_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'food-posts'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

-- RPC: ensure today's window exists (deterministic-ish random based on date)
create or replace function public.ensure_daily_window(p_date date default (timezone('utc', now()))::date)
returns public.daily_windows
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.daily_windows;
  seed int;
  hour_offset int;
  minute_offset int;
  opens timestamptz;
  closes timestamptz;
begin
  select * into existing from public.daily_windows where window_date = p_date;
  if found then
    return existing;
  end if;

  -- Stable pseudo-random from date string
  seed := abs(hashtext(p_date::text));
  -- Window opens between 11:00 and 20:00 UTC
  hour_offset := 11 + (seed % 10);
  minute_offset := (seed / 10) % 60;
  opens := (p_date::timestamptz + make_interval(hours => hour_offset, mins => minute_offset));
  closes := opens + interval '15 minutes';

  insert into public.daily_windows (window_date, opens_at, closes_at)
  values (p_date, opens, closes)
  on conflict (window_date) do update set window_date = excluded.window_date
  returning * into existing;

  return existing;
end;
$$;

revoke all on function public.ensure_daily_window(date) from public;
grant execute on function public.ensure_daily_window(date) to authenticated, anon;
