-- Every nudge in the app's sheet is accepted, and the gym one pushes its own text.
reset role;
create temp table saved_friendships_gym as select * from public.friendships;
create temp table saved_blocks_gym as select * from public.user_blocks;
delete from private.foodie_request_log;
delete from public.user_blocks;
delete from public.friendships;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[gym]', 'b0000000-0000-4000-8000-000000000002', 'ios');
delete from public.nudges;

select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select public.send_nudge('b0000000-0000-4000-8000-000000000002', k)
from unnest(array['whatcha_eating', 'eat_reminder', 'water', 'pics', 'lets_eat', 'gym']) k;
select pg_temp.assert_true((select count(distinct kind) = 6 from public.nudges), 'all six nudges are saved');
select pg_temp.expect_error($$select public.send_nudge('b0000000-0000-4000-8000-000000000002', 'nope')$$, 'P0001');

reset role;
select pg_temp.assert_true(exists (
  select 1 from net.calls c, jsonb_array_elements(c.body) m
  where m ->> 'to' = 'ExponentPushToken[gym]' and m ->> 'body' = 'go gym go go go 💪'
), 'the gym nudge pushes its text');

delete from public.push_tokens where token = 'ExponentPushToken[gym]';
delete from public.nudges;
delete from public.friendships;
insert into public.friendships select * from saved_friendships_gym;
insert into public.user_blocks select * from saved_blocks_gym;
delete from private.foodie_request_log;
