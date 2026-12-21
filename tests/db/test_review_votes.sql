-- Review votes: thumbs up / down on others' reviews, public totals, private voters.
-- Ana reviews a spot. Ben, cyd and dee vote on it.
insert into public.places (id, source_id, name, lat, lng) values
  ('e0000000-0000-4000-8000-0000000000a1', 'N900001', 'Vote Test Diner', 40.7, -74.0);
insert into public.place_ratings (user_id, place_id, score) values
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000a1', 4.5);
insert into storage.objects (bucket_id, name) values
  ('review-photos', 'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000000f1.jpg'),
  ('review-photos', 'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000000f2.jpg');
insert into public.place_reviews (id, user_id, place_id, body, photos) values
  ('e0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-0000000000a1', 'great noodles',
   array['a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000000f1.jpg',
         'a0000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-0000000000f2.jpg']);
delete from public.user_blocks;
delete from public.content_reports where target_id = 'e0000000-0000-4000-8000-0000000000b1';

-- You can't vote on your own review.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$insert into public.review_votes (review_id, vote)
  values ('e0000000-0000-4000-8000-0000000000b1', 1)$$, '42501');

-- Ben and cyd vote up, dee votes down; only ±1 is allowed.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$insert into public.review_votes (review_id, vote)
  values ('e0000000-0000-4000-8000-0000000000b1', 2)$$, '23514');
insert into public.review_votes (review_id, vote) values ('e0000000-0000-4000-8000-0000000000b1', 1);
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
insert into public.review_votes (review_id, vote) values ('e0000000-0000-4000-8000-0000000000b1', 1);
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
insert into public.review_votes (review_id, vote) values ('e0000000-0000-4000-8000-0000000000b1', -1);
-- A second vote from the same person is refused; changing it is an update.
select pg_temp.expect_error($$insert into public.review_votes (review_id, vote)
  values ('e0000000-0000-4000-8000-0000000000b1', 1)$$, '23505');

-- Everyone sees the totals; each person sees only their own vote.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select ups = 2 and downs = 1 and mine is null
  from public.review_votes_for(array['e0000000-0000-4000-8000-0000000000b1'::uuid])), 'the author sees the totals');
select pg_temp.assert_true((select count(*) = 0 from public.review_votes), 'the author can''t see who voted');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select mine = -1
  from public.review_votes_for(array['e0000000-0000-4000-8000-0000000000b1'::uuid])), 'a voter sees their own vote');
select pg_temp.assert_true((select count(*) = 1 from public.review_votes), 'a voter reads only their own row');

-- Dee changes their mind, then ben takes his vote back.
update public.review_votes set vote = 1 where review_id = 'e0000000-0000-4000-8000-0000000000b1';
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
delete from public.review_votes where review_id = 'e0000000-0000-4000-8000-0000000000b1';
-- Ben can't touch dee's vote.
update public.review_votes set vote = -1 where user_id = 'd0000000-0000-4000-8000-000000000004';
select pg_temp.assert_true((select ups = 2 and downs = 0 and mine is null
  from public.review_votes_for(array['e0000000-0000-4000-8000-0000000000b1'::uuid])), 'votes change and come back off');

-- A review you reported, or whose author you blocked, can't be voted on and returns no totals.
reset role;
insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason) values
  ('b0000000-0000-4000-8000-000000000002', 'review', 'e0000000-0000-4000-8000-0000000000b1',
   'a0000000-0000-4000-8000-000000000001', 'spam');
insert into public.user_blocks (blocker_id, blocked_id) values
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$insert into public.review_votes (review_id, vote)
  values ('e0000000-0000-4000-8000-0000000000b1', -1)$$, '42501');
select pg_temp.assert_true((select count(*) = 0
  from public.review_votes_for(array['e0000000-0000-4000-8000-0000000000b1'::uuid])), 'a reported review has no totals');
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$update public.review_votes set vote = -1
  where review_id = 'e0000000-0000-4000-8000-0000000000b1'$$, '42501');

-- Deleting the review deletes its votes.
reset role;
delete from public.place_reviews where id = 'e0000000-0000-4000-8000-0000000000b1';
select pg_temp.assert_true((select count(*) = 0 from public.review_votes
  where review_id = 'e0000000-0000-4000-8000-0000000000b1'), 'votes go with their review');
delete from public.user_blocks;
