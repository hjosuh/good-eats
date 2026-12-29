-- Helpful-first reviews, reviewer stats, vibes, plate dishes in "what to order", the vote digest, and the late-plate cap.
-- Other checks rely on the circle as they left it, so it's put back at the end.
create temp table saved_friendships_test_review_extras as select * from public.friendships;
create temp table saved_blocks_test_review_extras as select * from public.user_blocks;
delete from public.user_blocks;
delete from public.friendships;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted');
insert into public.places (id, source_id, name, lat, lng) values
  ('e0000000-0000-4000-8000-0000000000d1', 'N900201', 'Vibe Bistro', 40.7, -74.0);
insert into public.place_ratings (user_id, place_id, score) values
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000d1', 4.0),
  ('c0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-0000000000d1', 4.5);
insert into storage.objects (bucket_id, name) values
  ('review-photos', 'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000001f1.jpg'),
  ('review-photos', 'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000001f2.jpg'),
  ('review-photos', 'c0000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-0000000001f3.jpg'),
  ('review-photos', 'c0000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-0000000001f4.jpg');
insert into public.place_reviews (id, user_id, place_id, body, photos, vibes) values
  ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000d1', 'ok',
   array['a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000001f1.jpg',
         'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000001f2.jpg'], array['date_night']),
  ('e0000000-0000-4000-8000-0000000000e2', 'c0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-0000000000d1', 'great',
   array['c0000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-0000000001f3.jpg',
         'c0000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-0000000001f4.jpg'], array['date_night', 'cozy']);
select pg_temp.expect_error($$update public.place_reviews set vibes = array['nightclub'] where id = 'e0000000-0000-4000-8000-0000000000e1'$$, '23514');
select pg_temp.assert_true((select vibes = array['date_night', 'cozy'] from public.places where id = 'e0000000-0000-4000-8000-0000000000d1'),
  'a spot''s vibes roll up from its reviews, most picked first');

-- Reviews run to 2000 characters.
update public.place_reviews set body = rpad('so good ', 2000, 'yum ') || ' ' where id = 'e0000000-0000-4000-8000-0000000000e1';
select pg_temp.expect_error($$update public.place_reviews set body = repeat('a', 2001) where id = 'e0000000-0000-4000-8000-0000000000e1'$$, '23514');
select pg_temp.expect_error($$update public.place_reviews set body = '  ' where id = 'e0000000-0000-4000-8000-0000000000e1'$$, '23514');

-- Cyd's review gets two thumbs up, so it leads for ben (who has no review here).
insert into public.review_votes (review_id, user_id, vote) values
  ('e0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000001', 1),
  ('e0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-000000000002', 1);
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select public.place_detail('e0000000-0000-4000-8000-0000000000d1') -> 'reviews' -> 0 ->> 'id'
  = 'e0000000-0000-4000-8000-0000000000e2'), 'the most helpful review comes first');
select pg_temp.assert_true((select (public.place_detail('e0000000-0000-4000-8000-0000000000d1') -> 'reviews' -> 0 ->> 'ups')::int = 2),
  'reviews carry their helpful count');
select pg_temp.assert_true((select helpful = 2 and reviews = 1 and not top_reviewer
  from public.reviewer_stats('c0000000-0000-4000-8000-000000000003')), 'reviewer stats count thumbs up');
select pg_temp.assert_true((select count(*) = 1 from public.explore_places(40, -75, 41, -73, p_vibe => 'cozy')
  where id = 'e0000000-0000-4000-8000-0000000000d1'), 'the map filters by vibe');

-- Plate dishes: a foodie's dish shows; a single stranger's doesn't.
reset role;
insert into public.posts (id, user_id, eaten_on, food_path, place_id, dish, location_name) values
  ('f0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000001', current_date,
   'a0000000-0000-4000-8000-000000000001/' || current_date || '/f0000000-0000-4000-8000-0000000000c1-food.jpg',
   'e0000000-0000-4000-8000-0000000000d1', 'Spicy Rigatoni', 'Vibe Bistro'),
  ('f0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-000000000004', current_date,
   'd0000000-0000-4000-8000-000000000004/' || current_date || '/f0000000-0000-4000-8000-0000000000c2-food.jpg',
   'e0000000-0000-4000-8000-0000000000d1', 'secret menu item', 'Vibe Bistro');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select public.place_detail('e0000000-0000-4000-8000-0000000000d1') -> 'dishes'
  @> '[{"name": "spicy rigatoni"}]'::jsonb), 'a foodie''s plate dish feeds what to order');
select pg_temp.assert_true((select not (public.place_detail('e0000000-0000-4000-8000-0000000000d1') -> 'dishes'
  @> '[{"name": "secret menu item"}]'::jsonb)), 'one stranger''s plate dish stays private');

-- The daily digest pushes cyd once for both thumbs, then not again.
reset role;
insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[cyd-votes]', 'c0000000-0000-4000-8000-000000000003', 'ios')
  on conflict do nothing;
delete from net.calls;
select private.send_review_vote_digests();
select pg_temp.assert_true((select count(*) = 1 from net.calls where body -> 0 ->> 'to' = 'ExponentPushToken[cyd-votes]'
  and body -> 0 ->> 'title' = '2 people found your reviews helpful 👍'), 'the vote digest counts new thumbs up');
select private.send_review_vote_digests();
select pg_temp.assert_true((select count(*) = 1 from net.calls where body -> 0 ->> 'to' = 'ExponentPushToken[cyd-votes]'),
  'and doesn''t repeat them');
select private.send_weekly_digests();

-- A plate logged late unlocks its day only within 7 days.
insert into public.posts (id, user_id, eaten_on, food_path, backdated, created_at) values
  ('f0000000-0000-4000-8000-0000000000c3', 'b0000000-0000-4000-8000-000000000002', current_date - 30,
   'b0000000-0000-4000-8000-000000000002/' || (current_date - 30) || '/f0000000-0000-4000-8000-0000000000c3-food.jpg', true, now()),
  ('f0000000-0000-4000-8000-0000000000c4', 'b0000000-0000-4000-8000-000000000002', current_date - 3,
   'b0000000-0000-4000-8000-000000000002/' || (current_date - 3) || '/f0000000-0000-4000-8000-0000000000c4-food.jpg', true, now());
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true(not public.has_posted_today(current_date - 30), 'a plate logged a month late doesn''t unlock');
select pg_temp.assert_true(public.has_posted_today(current_date - 3), 'a plate logged 3 days late does');
reset role;
delete from public.posts where id::text like 'f0000000-0000-4000-8000-0000000000c%';
delete from public.place_reviews where id::text like 'e0000000-0000-4000-8000-0000000000e%';
delete from public.place_ratings where place_id = 'e0000000-0000-4000-8000-0000000000d1';
delete from public.places where id = 'e0000000-0000-4000-8000-0000000000d1';
delete from private.vote_digests;
reset role;
delete from public.friendships;
insert into public.friendships select * from saved_friendships_test_review_extras;
insert into public.user_blocks select * from saved_blocks_test_review_extras;
delete from public.push_tokens where token = 'ExponentPushToken[cyd-votes]';
