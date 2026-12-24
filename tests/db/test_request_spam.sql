-- Adding, cancelling and adding again can't spam someone, and undoing an accidental cancel still works.
reset role;
create temp table saved_friendships_spam as select * from public.friendships;
delete from public.friendships;
delete from private.foodie_request_log;
delete from private.alert_log;
delete from net.calls;
insert into public.push_tokens (user_id, token, platform) values
  ('a0000000-0000-4000-8000-000000000001', 'ExponentPushToken[ana-spam]', 'ios'),
  ('b0000000-0000-4000-8000-000000000002', 'ExponentPushToken[ben-spam]', 'ios');

select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.friendships (requester_id, addressee_id, created_at) values
  (auth.uid(), 'b0000000-0000-4000-8000-000000000002', now() - interval '3 days');
select pg_temp.assert_true((select created_at = now() from public.friendships where requester_id = auth.uid()),
  'the app cannot backdate a request');
delete from public.friendships where requester_id = auth.uid();
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 1 from public.friendships where requester_id = auth.uid()),
  'an accidental cancel can be undone');
delete from public.friendships where requester_id = auth.uid();
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'b0000000-0000-4000-8000-000000000002');
delete from public.friendships where requester_id = auth.uid();
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id) values
  (auth.uid(), 'b0000000-0000-4000-8000-000000000002')$$, 'P0001');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'd0000000-0000-4000-8000-000000000004');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'to' = 'ExponentPushToken[ben-spam]'),
  'asking again after cancelling does not push again');

-- A day later both the request and its push work again.
update private.foodie_request_log set created_at = now() - interval '25 hours';
update private.alert_log set sent_at = now() - interval '25 hours';
delete from net.calls;
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'b0000000-0000-4000-8000-000000000002');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'to' = 'ExponentPushToken[ben-spam]'),
  'a request the next day pushes');

-- Nobody can send a request as someone else, and the error says nothing about that person's requests.
insert into private.foodie_request_log (requester_id, addressee_id) select
  'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004' from generate_series(1, 3);
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id) values
  ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004')$$, '42501');
reset role;

-- Asking again right after a reminder doesn't push a second time.
update public.friendships set created_at = now() - interval '2 days'
  where requester_id = 'a0000000-0000-4000-8000-000000000001' and addressee_id = 'b0000000-0000-4000-8000-000000000002';
update private.alert_log set sent_at = now() - interval '2 days';
delete from net.calls;
select private.send_request_reminders();
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
delete from public.friendships where requester_id = auth.uid() and addressee_id = 'b0000000-0000-4000-8000-000000000002';
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'b0000000-0000-4000-8000-000000000002');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'to' = 'ExponentPushToken[ben-spam]'),
  'a reminder counts as the day''s request push');

-- Accepting, removing and adding again pushes one accept.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
update public.friendships set status = 'accepted' where addressee_id = auth.uid();
delete from public.friendships where addressee_id = auth.uid();
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), 'b0000000-0000-4000-8000-000000000002');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
update public.friendships set status = 'accepted' where addressee_id = auth.uid();
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'to' = 'ExponentPushToken[ana-spam]'
  and body->0->>'title' like 'ben ito accepted%'), 'accepting again the same day does not push again');

-- Tagging the same foodie on the same plate again, or inviting them to the same list again, pushes once.
delete from net.calls;
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('f0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000001', current_date, 'sp/food.jpg');
delete from net.calls;
insert into public.post_tags (post_id, user_id) values
  ('f0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000002');
delete from public.post_tags where post_id = 'f0000000-0000-4000-8000-0000000000e1';
insert into public.post_tags (post_id, user_id) values
  ('f0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'title' like '%tagged you%'),
  'tagging again does not push again');
delete from net.calls;
insert into public.place_lists (id, owner_id, title) values
  ('f0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000001', 'spam test');
insert into public.place_list_members (list_id, user_id) values
  ('f0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-000000000002');
delete from public.place_list_members where list_id = 'f0000000-0000-4000-8000-0000000000e2';
insert into public.place_list_members (list_id, user_id) values
  ('f0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 1 from net.calls where body->0->>'title' like '%shared a list%'),
  'inviting to the same list again does not push again');

-- The hourly limit counts cancelled requests too, and requests sent in one go.
delete from public.friendships;
delete from private.foodie_request_log;
insert into auth.users (id)
  select (lpad(n::text, 8, '0') || '-0000-4000-8000-0000000000ef')::uuid from generate_series(1, 31) n;
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id)
  select auth.uid(), (lpad(n::text, 8, '0') || '-0000-4000-8000-0000000000ef')::uuid from generate_series(1, 31) n$$,
  'P0001');
insert into public.friendships (requester_id, addressee_id)
  select auth.uid(), (lpad(n::text, 8, '0') || '-0000-4000-8000-0000000000ef')::uuid from generate_series(1, 30) n;
delete from public.friendships where requester_id = auth.uid();
select pg_temp.expect_error($$insert into public.friendships (requester_id, addressee_id) values
  (auth.uid(), '00000031-0000-4000-8000-0000000000ef')$$, 'P0001');
reset role;

update private.foodie_request_log set created_at = now() - interval '25 hours';
select private.clear_spam_logs();
select pg_temp.assert_true((select count(*) = 0 from private.foodie_request_log), 'the log is cleared after a day');

delete from auth.users where id::text like '%-0000000000ef';
delete from public.place_lists where id = 'f0000000-0000-4000-8000-0000000000e2';
delete from public.posts where id = 'f0000000-0000-4000-8000-0000000000e1';
delete from public.push_tokens where token like 'ExponentPushToken[%-spam]';
delete from public.friendships;
insert into public.friendships select * from saved_friendships_spam;
delete from private.foodie_request_log;
delete from private.alert_log;
delete from net.calls;
