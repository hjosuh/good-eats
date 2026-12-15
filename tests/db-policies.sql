-- Run only against an empty, disposable local PostgreSQL database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, storage to authenticated;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

\ir ../supabase/migrations/20261205024522_good_eats_core_schema.sql
\ir ../supabase/migrations/20261205024813_harden_security_definer_grants.sql
\ir ../supabase/migrations/20261205030232_daily_window_live_fallback.sql

-- The post-related part of the existing anytime-posts migration (no pg_net needed).
alter table public.posts drop constraint posts_user_day_unique;
alter table public.posts rename column window_date to eaten_on;
create or replace function public.has_posted_today(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.posts p where p.user_id = (select auth.uid()) and p.eaten_on = d)
$$;

-- The nudge/push part of the same migration, with pg_net and Vault swapped for recording stubs.
create schema private;
revoke all on schema private from public, anon, authenticated;
create schema net;
create table net.calls (url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$
  insert into net.calls values (url, body, headers) returning 1::bigint
$$;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android'))
);
create function private.display_name(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select lower(coalesce(nullif(trim(p.display_name), ''), p.username)) from public.profiles p where p.id = p_user
$$;
create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('whatcha_eating', 'eat_reminder', 'water', 'pics', 'lets_eat')),
  created_at timestamptz not null default now(),
  constraint nudges_no_self check (sender_id <> recipient_id)
);
alter table public.nudges enable row level security;
grant select on public.nudges to authenticated;
create policy "nudges_select_involved"
  on public.nudges for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

\ir ../supabase/migrations/20261205072131_memories_and_post_responses.sql
\ir ../supabase/migrations/20261205072137_profile_avatars.sql
\ir ../supabase/migrations/20261205072155_fix_reaction_emoji_constraint.sql
\ir ../supabase/migrations/20261205080311_reaction_thumbs_down.sql
\ir ../supabase/migrations/20261205080319_reaction_selfie_stays.sql
\ir ../supabase/migrations/20261205080326_reactions_cannot_be_removed.sql
\ir ../supabase/migrations/20261205080454_post_place_and_song_details.sql
\ir ../supabase/migrations/20261205091455_nudges_ten_per_minute_push_access_token.sql
-- A self-reaction left over from before the rule; it must stay hidden once the rule exists.
insert into auth.users (id) values ('55555555-5555-4555-8555-555555555555');
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '55555555-5555-4555-8555-555555555555', '2026-12-05', 'legacy/food.jpg');
insert into public.post_reactions (post_id, user_id, emoji) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '55555555-5555-4555-8555-555555555555', U&'\+01F60D');
\ir ../supabase/migrations/20261205115449_no_reactions_on_own_plates.sql
\ir ../supabase/migrations/20261210223327_plate_owner_deletes_reaction_photos.sql
\ir ../supabase/migrations/20261210223341_reactions_can_be_removed.sql

create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end;
$$;
create function pg_temp.expect_error(statement text, expected_state text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected_state then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE % for %', expected_state, statement;
end;
$$;

insert into auth.users (id) values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222'),
  ('33333333-3333-4333-8333-333333333333'),
  ('44444444-4444-4444-8444-444444444444');
insert into public.friendships (requester_id, addressee_id, status) values
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'accepted'),
  ('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'accepted');
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', '2026-12-05', 'owner/food.jpg'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '33333333-3333-4333-8333-333333333333', '2026-12-05', 'friend/food.jpg'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-4444-4444-8444-444444444444', '2026-12-05', 'stranger/food.jpg');

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
insert into public.post_comments (post_id, user_id, body) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', auth.uid(), 'Owner comment');
update public.posts set location_name = 'Local cafe',
  apple_music_url = 'https://music.apple.com/us/album/test/123?i=456',
  apple_music_title = 'Test song' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pg_temp.assert_true((select location_name = 'Local cafe' from public.posts
  where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'post metadata persists');
select pg_temp.expect_error(
  $$update public.posts set apple_music_url = 'https://evil.invalid/song' where user_id = auth.uid()$$, '23514');

-- Map-picked places and searched songs carry extra details that stay consistent with the name/url.
update public.posts set location_lat = 40.7306, location_lng = -74.0021,
  location_address = '7 Carmine St, New York, NY',
  apple_music_artist = 'Test artist',
  apple_music_artwork_url = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/a/b/c/100x100bb.jpg'
  where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pg_temp.assert_true((select location_lat = 40.7306 and apple_music_artist = 'Test artist' from public.posts
  where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'place and song details persist');
select pg_temp.expect_error(
  $$update public.posts set location_lat = null where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.posts set location_lat = 91 where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.posts set location_name = null where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.posts set apple_music_url = null where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.posts set apple_music_artwork_url = 'https://evil.invalid/pixel.png' where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.posts set apple_music_artwork_url = 'https://mzstatic.com.evil.invalid/pixel.png' where user_id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$insert into public.post_comments(post_id,user_id,body) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),'   ')$$, '23514');

set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select pg_temp.assert_true((select count(*) = 0 from public.post_comments), 'locked friend cannot read comments');
select pg_temp.expect_error(
  $$insert into public.post_comments(post_id,user_id,body) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),'Not unlocked')$$, '42501');
select pg_temp.expect_error(
  $$insert into storage.objects(bucket_id,name) values ('post-reactions','22222222-2222-4222-8222-222222222222/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555.jpg')$$, '42501');

set local request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
select pg_temp.assert_true((select count(*) = 1 from public.post_comments), 'unlocked friend can read comments');
insert into public.post_comments(post_id,user_id,body) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),'Friend comment');
insert into storage.objects(bucket_id,name) values
  ('post-reactions','33333333-3333-4333-8333-333333333333/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555.jpg');
insert into public.post_reactions(post_id,user_id,emoji,photo_path) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),U&'\+01F60D',
   '33333333-3333-4333-8333-333333333333/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555.jpg');
insert into public.post_reactions(post_id,user_id,emoji) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),U&'\+01F525')
  on conflict (post_id,user_id) do update set emoji = excluded.emoji;
select pg_temp.assert_true((select count(*) = 1 from public.post_reactions), 'one editable reaction per user/post');
select pg_temp.expect_error(
  $$insert into public.post_comments(post_id,user_id,body) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Spoofed')$$, '42501');
select pg_temp.expect_error(
  $$update public.post_reactions set photo_path = '11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555.jpg' where user_id = auth.uid()$$, '23514');
delete from public.post_comments where user_id = '11111111-1111-4111-8111-111111111111';
select pg_temp.assert_true((select count(*) = 2 from public.post_comments), 'cannot delete another user comment');

set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'post-reactions'),
  'post owner can read friend reaction photos');
delete from public.post_reactions where user_id <> auth.uid();
select pg_temp.assert_true((select count(*) = 1 from public.post_reactions), 'post owner cannot remove a foodie reaction');

-- Deleting a plate cleans up the reaction selfies on it, but only on plates you own.
reset role;
insert into storage.objects(bucket_id,name) values
  ('post-reactions','22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/99999999-9999-4999-8999-999999999999.jpg');
insert into public.post_reactions(post_id,user_id,emoji,photo_path) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222',U&'\+01F60D',
   '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/99999999-9999-4999-8999-999999999999.jpg');
set local role authenticated;
select pg_temp.assert_true((select count(*) = 2 from storage.objects where bucket_id = 'post-reactions'),
  'both reaction photos are visible to the plate owner');
delete from storage.objects where bucket_id = 'post-reactions';
reset role;
select pg_temp.assert_true((select count(*) = 0 from storage.objects where bucket_id = 'post-reactions'
  and name like '%/aaaaaaaa-%'), 'post owner can delete reaction photos on their plate');
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'post-reactions'
  and name like '%/bbbbbbbb-%'), 'cannot delete reaction photos on someone else''s plate');
delete from public.post_reactions where post_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
delete from storage.objects where bucket_id = 'post-reactions';
set local role authenticated;

select pg_temp.expect_error(
  $$insert into public.post_reactions(post_id,user_id,emoji) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),U&'\+01F60D')$$, '42501');
select pg_temp.assert_true((select count(*) = 1 from public.post_reactions), 'owner cannot react to their own plate');

set local request.jwt.claim.sub = '55555555-5555-4555-8555-555555555555';
select pg_temp.assert_true((select count(*) = 0 from public.post_reactions), 'older self-reactions stay hidden');
update public.post_reactions set emoji = U&'\+01F525' where user_id = auth.uid();
reset role;
select pg_temp.assert_true((select emoji = U&'\+01F60D' from public.post_reactions
  where user_id = '55555555-5555-4555-8555-555555555555'), 'older self-reactions cannot be edited');
set local role authenticated;

set local request.jwt.claim.sub = '44444444-4444-4444-8444-444444444444';
select pg_temp.assert_true((select count(*) = 0 from public.post_comments), 'stranger cannot read comments');
select pg_temp.assert_true((select count(*) = 0 from public.post_reactions), 'stranger cannot read reactions');
select pg_temp.assert_true((select count(*) = 0 from storage.objects where bucket_id = 'post-reactions'),
  'stranger cannot read reaction photos');
select pg_temp.expect_error(
  $$insert into public.post_reactions(post_id,user_id,emoji) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),U&'\+01F60D')$$, '42501');

-- The emoji can change (thumbs down included) and the selfie can be retaken but not cleared; the whole reaction can go.
set local request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
update public.post_reactions set emoji = U&'\+01F44E' where user_id = auth.uid();
select pg_temp.assert_true((select emoji = U&'\+01F44E' from public.post_reactions where user_id = auth.uid()),
  'a reaction can be switched to thumbs down');
select pg_temp.expect_error(
  $$update public.post_reactions set emoji = U&'\+01F44D' where user_id = auth.uid()$$, '23514');
update public.post_reactions set
  photo_path = '33333333-3333-4333-8333-333333333333/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/88888888-8888-4888-8888-888888888888.jpg'
  where user_id = auth.uid();
select pg_temp.assert_true((select photo_path like '%/88888888-%' from public.post_reactions where user_id = auth.uid()),
  'a reaction selfie can be retaken');
select pg_temp.expect_error(
  $$update public.post_reactions set photo_path = null where user_id = auth.uid()$$, '23514');
delete from public.post_reactions where user_id = auth.uid();
select pg_temp.assert_true((select count(*) = 0 from public.post_reactions), 'own reaction can be removed');
delete from storage.objects where bucket_id = 'post-reactions';
delete from public.post_comments where user_id = auth.uid();
select pg_temp.assert_true((select count(*) = 1 from public.post_comments), 'own comment can be removed');
reset role;
select pg_temp.assert_true((select not public from storage.buckets where id = 'post-reactions'),
  'reaction bucket is private');

-- Profile photos
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
insert into storage.objects(bucket_id,name) values
  ('avatars','11111111-1111-4111-8111-111111111111/66666666-6666-4666-8666-666666666666.jpg');
update public.profiles set avatar_url = '11111111-1111-4111-8111-111111111111/66666666-6666-4666-8666-666666666666.jpg'
  where id = auth.uid();
select pg_temp.assert_true((select avatar_url is not null from public.profiles where id = auth.uid()),
  'owner can set an avatar path');
select pg_temp.expect_error(
  $$update public.profiles set avatar_url = 'https://evil.invalid/tracker.jpg' where id = auth.uid()$$, '23514');
select pg_temp.expect_error(
  $$update public.profiles set avatar_url = '22222222-2222-4222-8222-222222222222/66666666-6666-4666-8666-666666666666.jpg' where id = auth.uid()$$, '23514');

set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select pg_temp.assert_true((select avatar_url is not null from public.profiles
  where id = '11111111-1111-4111-8111-111111111111'), 'others can read the avatar path');
select pg_temp.expect_error(
  $$insert into storage.objects(bucket_id,name) values ('avatars','11111111-1111-4111-8111-111111111111/77777777-7777-4777-8777-777777777777.jpg')$$, '42501');
select pg_temp.expect_error(
  $$insert into storage.objects(bucket_id,name) values ('avatars','22222222-2222-4222-8222-222222222222/avatar.png')$$, '42501');
delete from storage.objects where bucket_id = 'avatars';
update public.profiles set avatar_url = null where id = '11111111-1111-4111-8111-111111111111';

set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'avatars'),
  'others cannot delete an avatar file');
select pg_temp.assert_true((select avatar_url is not null from public.profiles where id = auth.uid()),
  'others cannot clear an avatar');
delete from storage.objects where bucket_id = 'avatars';
update public.profiles set avatar_url = null where id = auth.uid();
reset role;
select pg_temp.assert_true((select count(*) = 0 from storage.objects where bucket_id = 'avatars'),
  'owner can delete their avatar file');
select pg_temp.assert_true((select public and allowed_mime_types = array['image/jpeg']
  from storage.buckets where id = 'avatars'), 'avatar bucket is public and jpeg-only');

-- Nudges: spam is fine up to 10 a minute per sender and foodie
insert into public.push_tokens values ('ExponentPushToken[two]', '22222222-2222-4222-8222-222222222222', 'ios');
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.send_nudge('22222222-2222-4222-8222-222222222222', 'pics') from generate_series(1, 10);
select pg_temp.assert_true((select count(*) = 10 from public.nudges where sender_id = auth.uid()),
  'ten nudges in a minute go through');
select pg_temp.expect_error(
  $$select public.send_nudge('22222222-2222-4222-8222-222222222222', 'pics')$$, 'P0001');
select pg_temp.assert_true((select count(*) = 10 from public.nudges where sender_id = auth.uid()),
  'the eleventh nudge in a minute is blocked');
select public.send_nudge('33333333-3333-4333-8333-333333333333', 'water');
select pg_temp.assert_true((select count(*) = 11 from public.nudges where sender_id = auth.uid()),
  'the limit is per foodie, not global');
select pg_temp.expect_error(
  $$select public.send_nudge('44444444-4444-4444-8444-444444444444', 'pics')$$, 'P0001');
select pg_temp.expect_error(
  $$select public.send_nudge('22222222-2222-4222-8222-222222222222', 'nope')$$, 'P0001');
set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select public.send_nudge('11111111-1111-4111-8111-111111111111', 'lets_eat');
select pg_temp.assert_true((select count(*) = 1 from public.nudges where sender_id = auth.uid()),
  'the limit is per sender');
reset role;
select pg_temp.assert_true((select count(*) = 10 and bool_and(not headers ? 'Authorization') from net.calls
  where url = 'https://exp.host/--/api/v2/push/send'), 'pushes go to Expo, one per nudge, without a token by default');

insert into vault.decrypted_secrets values ('expo_access_token', 'test-token');
insert into public.push_tokens values ('ExponentPushToken[three]', '33333333-3333-4333-8333-333333333333', 'android');
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.send_nudge('33333333-3333-4333-8333-333333333333', 'pics');
reset role;
select pg_temp.assert_true((select headers ->> 'Authorization' = 'Bearer test-token' from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[three]'), 'pushes carry the Expo access token when Vault has one');
rollback;
