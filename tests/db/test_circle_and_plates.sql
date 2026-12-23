-- Requests push the addressee, acceptance pushes the sender, and a reverse request is refused.
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[ana]', 'a0000000-0000-4000-8000-000000000001', 'ios'),
  ('ExponentPushToken[ben]', 'b0000000-0000-4000-8000-000000000002', 'ios');
delete from net.calls;
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.friendships (requester_id, addressee_id) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[ben]' and body -> 0 ->> 'title' like 'ana lima %' and body -> 0 ->> 'body' like 'new foodie request%'),
  'a request pushes the addressee');

select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001')$$, 'P0001');
update public.friendships set status = 'accepted' where addressee_id = auth.uid();
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[ana]' and body -> 0 ->> 'title' like 'ben ito accepted%'),
  'accepting pushes the sender');

-- The foodie requests switch mutes both.
insert into public.notification_prefs (user_id, circle) values ('d0000000-0000-4000-8000-000000000004', false);
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[dee]', 'd0000000-0000-4000-8000-000000000004', 'android');
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
insert into public.friendships (requester_id, addressee_id) values
  ('c0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004');
reset role;
select pg_temp.assert_true((select count(*) = 0 from net.calls where body -> 0 ->> 'to' = 'ExponentPushToken[dee]'),
  'foodie request pushes respect the switch');

-- Request rate limit: the 31st request in an hour is refused.
insert into auth.users (id)
  select (lpad(n::text, 8, '0') || '-0000-4000-8000-0000000000ee')::uuid from generate_series(1, 31) n;
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
insert into public.friendships (requester_id, addressee_id)
  select auth.uid(), (lpad(n::text, 8, '0') || '-0000-4000-8000-0000000000ee')::uuid from generate_series(1, 29) n;
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id) values
  (auth.uid(), '00000031-0000-4000-8000-0000000000ee')$$, 'P0001');
reset role;
delete from public.friendships where requester_id = 'c0000000-0000-4000-8000-000000000003';
delete from auth.users where id::text like '%-0000000000ee';

-- Plates: ana and ben are foodies. Ben posted today; ana hasn't, so his plate is locked for her.
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('f0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000002', current_date,
   'b0000000-0000-4000-8000-000000000002/' || current_date || '/f0000000-0000-4000-8000-00000000000b-food.jpg');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[ana]'
    and body -> 0 -> 'data' ->> 'url' = '/post/f0000000-0000-4000-8000-00000000000b'),
  'a just-ate push opens the plate');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select state = 'locked' and author_name = 'ben ito'
  from public.plate_preview('f0000000-0000-4000-8000-00000000000b')), 'a foodie plate is locked before you post');
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select state = 'missing' and author_id is null
  from public.plate_preview('f0000000-0000-4000-8000-00000000000b')), 'strangers learn nothing about a plate');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('f0000000-0000-4000-8000-00000000000a', auth.uid(), current_date, 'a/food.jpg');
select pg_temp.assert_true((select state = 'visible'
  from public.plate_preview('f0000000-0000-4000-8000-00000000000b')), 'posting unlocks the plate');

-- Comments: the 11th in a minute is refused.
insert into public.post_comments (post_id, user_id, body)
  select 'f0000000-0000-4000-8000-00000000000b', auth.uid(), 'yum ' || n from generate_series(1, 10) n;
select pg_temp.expect_error($$insert into public.post_comments (post_id, user_id, body)
  values ('f0000000-0000-4000-8000-00000000000b', auth.uid(), 'one more')$$, 'P0001');

-- Reactions can be removed by their author, not by anyone else.
insert into public.post_reactions (post_id, user_id, emoji) values
  ('f0000000-0000-4000-8000-00000000000b', auth.uid(), U&'\+01F60D');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
delete from public.post_reactions where user_id = 'a0000000-0000-4000-8000-000000000001';
reset role;
select pg_temp.assert_true((select count(*) = 1 from public.post_reactions), 'others cannot remove your reaction');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
delete from public.post_reactions where user_id = auth.uid();
reset role;
select pg_temp.assert_true((select count(*) = 0 from public.post_reactions), 'you can remove your own reaction');

-- Owners can edit and delete their plates; nobody else can.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
update public.posts set caption = 'hacked' where id = 'f0000000-0000-4000-8000-00000000000a';
delete from public.posts where id = 'f0000000-0000-4000-8000-00000000000a';
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select caption is null from public.posts where id = 'f0000000-0000-4000-8000-00000000000a'),
  'others cannot edit or delete your plate');
update public.posts set caption = 'edited' where id = 'f0000000-0000-4000-8000-00000000000a';
select pg_temp.assert_true((select caption = 'edited' from public.posts where id = 'f0000000-0000-4000-8000-00000000000a'),
  'you can edit your plate');
reset role;
delete from public.post_comments;
delete from public.posts;
delete from public.friendships;
delete from public.notification_prefs;
delete from public.push_tokens;
delete from net.calls;
