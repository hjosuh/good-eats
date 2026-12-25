-- Polls, plans and the moderation queue. Ana is foodies with ben and cyd, not dee.
-- Other checks rely on the circle as they left it, so it's put back at the end.
create temp table saved_friendships_test_polls_plans as select * from public.friendships;
create temp table saved_blocks_test_polls_plans as select * from public.user_blocks;
delete from public.user_blocks;
delete from public.friendships;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted'),
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'accepted');
insert into public.places (id, source_id, name, lat, lng) values
  ('e0000000-0000-4000-8000-0000000000c1', 'N900101', 'Poll Pizza', 40.7, -74.0),
  ('e0000000-0000-4000-8000-0000000000c2', 'N900102', 'Poll Pho', 40.7, -74.0),
  ('e0000000-0000-4000-8000-0000000000c3', 'N900103', 'Poll Tacos', 40.7, -74.0);
insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[ben-poll]', 'b0000000-0000-4000-8000-000000000002', 'ios')
  on conflict do nothing;
delete from net.calls;

-- Ana asks ben, cyd and dee; dee isn't her foodie, so dee is left out.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$select public.create_poll('where?', array['e0000000-0000-4000-8000-0000000000c1']::uuid[],
  array['b0000000-0000-4000-8000-000000000002']::uuid[])$$, '23514');
create temp table t_poll as
  select public.create_poll('', array['e0000000-0000-4000-8000-0000000000c1', 'e0000000-0000-4000-8000-0000000000c2']::uuid[],
    array['b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004']::uuid[]) as id;
grant select on t_poll to authenticated;
select pg_temp.assert_true((select count(*) = 3 from public.poll_members where poll_id = (select id from t_poll)),
  'the poll has ana, ben and cyd');
select pg_temp.assert_true((select question = 'where should we eat?' from public.polls where id = (select id from t_poll)),
  'an empty question gets the default');
reset role;
create temp table t_opts as select id, place_id from public.poll_options where poll_id = (select id from t_poll);
grant select on t_opts to authenticated;
select pg_temp.assert_true((select count(*) = 1 from net.calls where body -> 0 ->> 'to' = 'ExponentPushToken[ben-poll]'
  and body -> 0 -> 'data' ->> 'url' like '/poll/%'), 'invited foodies get a push that opens the poll');

-- Ben votes, changes his vote; dee can't see or vote.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
insert into public.poll_votes (poll_id, option_id)
  values ((select id from t_poll), (select id from t_opts where place_id = 'e0000000-0000-4000-8000-0000000000c1'));
update public.poll_votes set option_id = (select id from t_opts where place_id = 'e0000000-0000-4000-8000-0000000000c2')
  where poll_id = (select id from t_poll);
select pg_temp.assert_true((select count(*) = 1 from public.poll_votes), 'one vote per person');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select count(*) = 0 from public.polls where id = (select id from t_poll)), 'outsiders can''t see a poll');
select pg_temp.expect_error($$insert into public.poll_votes (poll_id, option_id)
  values ((select id from t_poll), (select id from t_opts limit 1))$$, '42501');

-- Once ana closes it, nobody can vote.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select public.close_poll((select id from t_poll));
select pg_temp.assert_true((select closes_at > now() from public.polls where id = (select id from t_poll)),
  'only the creator can close a poll');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select public.close_poll((select id from t_poll));
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$insert into public.poll_votes (poll_id, option_id)
  values ((select id from t_poll), (select id from t_opts limit 1))$$, '42501');

-- Plans: ana makes one from the poll with ben; ben answers; cyd can't see it until he's added.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
create temp table t_plan as
  select public.create_plan('friday ramen', 'e0000000-0000-4000-8000-0000000000c2', now() + interval '2 days',
    array['b0000000-0000-4000-8000-000000000002']::uuid[], (select id from t_poll)) as id;
grant select on t_plan to authenticated;
select pg_temp.assert_true((select status = 'going' from public.plan_members
  where plan_id = (select id from t_plan) and user_id = auth.uid()), 'the creator is going');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
update public.plan_members set status = 'maybe' where plan_id = (select id from t_plan) and user_id = auth.uid();
update public.plan_members set status = 'out' where plan_id = (select id from t_plan) and user_id <> auth.uid();
select pg_temp.assert_true((select string_agg(status, ',' order by status) = 'going,maybe' from public.plan_members
  where plan_id = (select id from t_plan)), 'you answer only for yourself');
update public.plans set title = 'hijacked' where id = (select id from t_plan);
select pg_temp.assert_true((select title = 'friday ramen' from public.plans where id = (select id from t_plan)),
  'only the creator edits a plan');
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select count(*) = 0 from public.plans where id = (select id from t_plan)), 'plans are private');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select public.invite_to_plan((select id from t_plan), array['c0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004']::uuid[]);
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select count(*) = 1 from public.plans where id = (select id from t_plan)), 'an added foodie sees the plan');
select pg_temp.assert_true((select count(*) = 3 from public.plan_members where plan_id = (select id from t_plan)),
  'non-foodies can''t be added');

-- Ending: only ana can, and not before it starts. She marks who came and types in plus ones.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$select public.end_plan((select id from t_plan), '{}')$$, 'P0001');
update public.plans set starts_at = now() - interval '2 hours' where id = (select id from t_plan);
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$select public.end_plan((select id from t_plan), '{}')$$, '42501');
select pg_temp.expect_error($$update public.plans set plus_ones = '{x}' where id = (select id from t_plan)$$, '42501');
select pg_temp.expect_error($$update public.plan_members set attended = true where user_id = auth.uid()$$, '42501');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$select public.end_plan((select id from t_plan), '{}', array['kill yourself'])$$, 'P0001');
select pg_temp.expect_error($$select public.end_plan((select id from t_plan), '{}', array_fill('x'::text, array[11]))$$, 'P0001');
select pg_temp.expect_error($$select public.end_plan((select id from t_plan), '{}', array[repeat('x', 41)])$$, 'P0001');
select pg_temp.assert_true((select ended_at is null from public.plans where id = (select id from t_plan)),
  'a refused ending changes nothing');
select public.end_plan((select id from t_plan),
  array['a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000004']::uuid[],
  array['  Big   Mike ', ' ', 'Sam']);
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select ended_at is not null and plus_ones = array['Big Mike', 'Sam'] from public.plans
  where id = (select id from t_plan)), 'everyone in the plan sees it ended, with the plus ones');
select pg_temp.assert_true((select count(*) = 3 and count(*) filter (where attended) = 2
    and bool_and(attended = (user_id <> auth.uid())) from public.plan_members where plan_id = (select id from t_plan)),
  'who came is marked, and nobody outside the plan is added');
-- Ben came, so he can name who he brought. Cyd didn't, dee isn't in the plan, and ana's go through end_plan.
select pg_temp.expect_error($$select public.set_my_plus_ones((select id from t_plan), array['Zed'])$$, 'P0001');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($$select public.set_my_plus_ones((select id from t_plan), array['Zed'])$$, '42501');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$select public.set_my_plus_ones((select id from t_plan), array['Zed'])$$, 'P0001');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$select public.set_my_plus_ones((select id from t_plan), array['kill yourself'])$$, 'P0001');
select pg_temp.expect_error($$select public.set_my_plus_ones((select id from t_plan), array_fill('x'::text, array[11]))$$, 'P0001');
select pg_temp.expect_error($$update public.plan_members set plus_ones = '{x}' where user_id = auth.uid()$$, '42501');
select public.set_my_plus_ones((select id from t_plan), array[' Lou ', '']);
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select jsonb_object_agg(user_id, plus_ones) filter (where plus_ones <> '{}')
    = '{"b0000000-0000-4000-8000-000000000002": ["Lou"]}' from public.plan_members where plan_id = (select id from t_plan)),
  'everyone in the plan sees whose plus one it is');
select pg_temp.assert_true((select plus_ones = array['Big Mike', 'Sam'] from public.plans where id = (select id from t_plan)),
  'and the planner''s own are untouched');
-- Answers and invites are closed now, but ana can still fix who came.
update public.plan_members set status = 'going' where plan_id = (select id from t_plan) and user_id = auth.uid();
select pg_temp.assert_true((select status = 'invited' from public.plan_members
  where plan_id = (select id from t_plan) and user_id = auth.uid()), 'no answering an ended plan');
select pg_temp.expect_error($$select public.invite_to_plan((select id from t_plan), '{}')$$, 'P0001');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
create temp table t_ended as select ended_at from public.plans where id = (select id from t_plan);
select public.end_plan((select id from t_plan), array['c0000000-0000-4000-8000-000000000003']::uuid[]);
select pg_temp.assert_true((select ended_at = (select ended_at from t_ended) and plus_ones = '{}' from public.plans
  where id = (select id from t_plan)), 'editing who came keeps when it ended');
select pg_temp.assert_true((select array_agg(user_id) = array['c0000000-0000-4000-8000-000000000003']::uuid[]
  from public.plan_members where plan_id = (select id from t_plan) and attended), 'and replaces who came');
select pg_temp.assert_true((select bool_and(plus_ones = '{}') from public.plan_members where plan_id = (select id from t_plan)),
  'someone marked as not coming loses their plus ones');

-- Moderation: only admins see the queue; removing a comment closes its reports.
reset role;
insert into public.posts (id, user_id, eaten_on, food_path) values
  ('f0000000-0000-4000-8000-0000000000a9', 'b0000000-0000-4000-8000-000000000002', current_date,
   'b0000000-0000-4000-8000-000000000002/' || current_date || '/f0000000-0000-4000-8000-0000000000a9-food.jpg');
insert into public.post_comments (id, post_id, user_id, body) values
  ('f0000000-0000-4000-8000-0000000000b9', 'f0000000-0000-4000-8000-0000000000a9', 'a0000000-0000-4000-8000-000000000001', 'rude words');
insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason) values
  ('b0000000-0000-4000-8000-000000000002', 'comment', 'f0000000-0000-4000-8000-0000000000b9',
   'a0000000-0000-4000-8000-000000000001', 'harassment');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$select * from public.admin_reports()$$, '42501');
reset role;
insert into public.app_admins (user_id) values ('d0000000-0000-4000-8000-000000000004') on conflict do nothing;
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select preview = 'rude words' and reports = 1 from public.admin_reports()
  where target_id = 'f0000000-0000-4000-8000-0000000000b9'), 'admins see the report with a preview');
select public.admin_resolve('comment', 'f0000000-0000-4000-8000-0000000000b9', 'a0000000-0000-4000-8000-000000000001', 'remove');
reset role;
select pg_temp.assert_true((select count(*) = 0 from public.post_comments where id = 'f0000000-0000-4000-8000-0000000000b9'),
  'removing deletes the comment');
select pg_temp.assert_true((select status = 'actioned' from public.content_reports
  where target_id = 'f0000000-0000-4000-8000-0000000000b9'), 'and closes its reports');
delete from public.app_admins where user_id = 'd0000000-0000-4000-8000-000000000004';
delete from public.posts where id = 'f0000000-0000-4000-8000-0000000000a9';

-- Signed-out callers have no table grants at all.
select pg_temp.assert_true((select count(*) = 0 from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public'), 'anon has no table grants');
reset role;
delete from public.friendships;
insert into public.friendships select * from saved_friendships_test_polls_plans;
insert into public.user_blocks select * from saved_blocks_test_polls_plans;
delete from public.push_tokens where token = 'ExponentPushToken[ben-poll]';
