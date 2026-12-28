-- Suggestions: foodies of your foodies, or people who have left reviews when you share no one. Never plain strangers.
reset role;
create temp table saved_friendships_pymk as select * from public.friendships;
create temp table saved_blocks_pymk as select * from public.user_blocks;
delete from public.friendships;
delete from public.user_blocks;

insert into auth.users (id) values
  ('91000000-0000-4000-8000-000000000001'), ('92000000-0000-4000-8000-000000000002'),
  ('93000000-0000-4000-8000-000000000003'), ('94000000-0000-4000-8000-000000000004'),
  ('95000000-0000-4000-8000-000000000005');
update public.profiles set username = 'pk_new' where id = '91000000-0000-4000-8000-000000000001';
update public.profiles set username = 'pk_two', display_name = 'Pk Two' where id = '92000000-0000-4000-8000-000000000002';
update public.profiles set username = 'pk_one' where id = '93000000-0000-4000-8000-000000000003';
update public.profiles set username = 'pk_quiet' where id = '94000000-0000-4000-8000-000000000004';
-- 05 keeps its placeholder username and has a review.
insert into public.places (id, source_id, name, lat, lng) values
  ('90000000-0000-4000-8000-0000000000a1', 'N910001', 'Pk Diner', 40.7, -74.0),
  ('90000000-0000-4000-8000-0000000000a2', 'N910002', 'Pk Cafe', 40.7, -74.0);
create temp table pk_reviews (id uuid, who uuid, place uuid);
insert into pk_reviews values
  ('90000000-0000-4000-8000-0000000000b1', '92000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-0000000000a1'),
  ('90000000-0000-4000-8000-0000000000b2', '92000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-0000000000a2'),
  ('90000000-0000-4000-8000-0000000000b3', '93000000-0000-4000-8000-000000000003', '90000000-0000-4000-8000-0000000000a1'),
  ('90000000-0000-4000-8000-0000000000b4', '95000000-0000-4000-8000-000000000005', '90000000-0000-4000-8000-0000000000a1');
insert into public.place_ratings (user_id, place_id, score) select who, place, 4 from pk_reviews;
-- Only a rating, no review.
insert into public.place_ratings (user_id, place_id, score) values
  ('94000000-0000-4000-8000-000000000004', '90000000-0000-4000-8000-0000000000a1', 4);
insert into storage.objects (bucket_id, name)
  select 'review-photos', who || '/00000000-0000-4000-8000-0000000000' || n || '.jpg'
  from (select distinct who from pk_reviews) w, unnest(array['f1', 'f2']) n;
insert into public.place_reviews (id, user_id, place_id, body, photos)
  select id, who, place, 'good', array[who || '/00000000-0000-4000-8000-0000000000f1.jpg',
    who || '/00000000-0000-4000-8000-0000000000f2.jpg'] from pk_reviews;

-- Someone new with no one here.
select pg_temp.as_user('91000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select array_agg(username || ':' || review_count) = array['pk_two:2', 'pk_one:1']
  from public.people_you_may_know(30) where username like 'pk\_%'), 'reviewers are suggested, most reviews first');
select pg_temp.assert_true((select bool_and(review_count > 0 and mutual_count = 0 and username not like 'eater\_%'
  and id <> auth.uid()) from public.people_you_may_know(30)), 'no one without a review, no placeholders, not yourself');
select pg_temp.assert_true((select count(*) = 1 from public.people_you_may_know(1)), 'the limit holds');

-- Asking, blocking, or reporting their only review takes someone off the list.
reset role;
insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason) values
  ('91000000-0000-4000-8000-000000000001', 'review', '90000000-0000-4000-8000-0000000000b3', '93000000-0000-4000-8000-000000000003', 'spam');
select pg_temp.as_user('91000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 0 from public.people_you_may_know(30) where username = 'pk_one'),
  'a reported review does not count');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), '92000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 0 from public.people_you_may_know(30) where username = 'pk_two'),
  'someone you asked is not suggested');
reset role;
delete from public.friendships;
insert into public.user_blocks (blocker_id, blocked_id) values
  ('92000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001');
select pg_temp.as_user('91000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 0 from public.people_you_may_know(30) where username = 'pk_two'),
  'someone who blocked you is not suggested');

-- Once a foodie's foodie exists, only people you share someone with are suggested.
reset role;
delete from public.user_blocks;
insert into public.friendships (requester_id, addressee_id, status) values
  ('91000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000002', 'accepted'),
  ('92000000-0000-4000-8000-000000000002', '94000000-0000-4000-8000-000000000004', 'accepted');
select pg_temp.as_user('91000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select array_agg(username) = array['pk_quiet'] and bool_and(mutual_count = 1)
  and bool_and(mutual_names = array['Pk Two']) from public.people_you_may_know(30)), 'mutuals replace reviewers');

reset role;
set local role anon;
select pg_temp.expect_error('select * from public.people_you_may_know(5)', '42501');
reset role;

delete from public.content_reports where target_id = '90000000-0000-4000-8000-0000000000b3';
delete from auth.users where id::text ~ '^9[1-5]000000-';
delete from public.places where id::text like '90000000-%';
delete from storage.objects where name ~ '^9[1-5]000000-';
delete from public.friendships;
insert into public.friendships select * from saved_friendships_pymk;
insert into public.user_blocks select * from saved_blocks_pymk;
