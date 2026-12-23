-- The word filter, reporting polls and plans, deleting reported photos, and bans.
reset role;
create temp table saved_friendships_wf as select * from public.friendships;
create temp table saved_blocks_wf as select * from public.user_blocks;
delete from public.user_blocks;
delete from public.friendships;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted');

-- Food words, ordinary swearing and look-alikes of blocked words all pass.
select pg_temp.assert_true(not private.has_blocked_term(t), 'allowed: ' || t) from unnest(array[
  'spotted dick and coq au vin', 'broccoli rape with garlic', 'slutty brownies', 'this is so fucking good',
  'shiitake happens', 'raccoon eyes after this espresso martini', 'the kitchen was spic and span',
  'a chink in the armor of an otherwise great menu', 'grape soda, 5 stars, $15', 'chicken breast, juicy thighs',
  'pho king great', 'peacock pie', 'summa cum laude dinner', 'snigger', 'this wing sauce will kill you'
]) t;
select pg_temp.assert_true(private.has_blocked_term(t), 'blocked: ' || t) from unnest(array[
  'what a FAGGOT', 'f4gg0t', 'f@ggots', 'you retard!', 'kys', 'go kill yourself', 'send me nudes', 'free porn',
  'big_whore_22', 'i’ll kill you', 'i will shoot you', 'pedo'
]) t;
select pg_temp.assert_true(not private.has_blocked_term(null), 'no text is fine');

select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$insert into public.posts (user_id, eaten_on, food_path, caption) values
  (auth.uid(), current_date, auth.uid() || '/' || current_date || '/wf0-food.jpg', 'free porn')$$, 'P0001');
insert into public.posts (id, user_id, eaten_on, food_path, caption) values
  ('f0000000-0000-4000-8000-0000000000e1', auth.uid(), current_date,
   auth.uid() || '/' || current_date || '/f0000000-0000-4000-8000-0000000000e1-food.jpg', 'dinner');
select pg_temp.expect_error($$update public.posts set caption = 'kys' where id = 'f0000000-0000-4000-8000-0000000000e1'$$, 'P0001');
select pg_temp.expect_error($$update public.profiles set display_name = 'retard' where id = auth.uid()$$, 'P0001');
select pg_temp.expect_error($$update public.profiles set username = 'big_whore' where id = auth.uid()$$, 'P0001');
select pg_temp.expect_error($$update public.posts set location_name = 'free porn' where id = 'f0000000-0000-4000-8000-0000000000e1'$$, 'P0001');
select pg_temp.expect_error($$select public.upsert_place('N987654321', 'free porn', 1, 1)$$, 'P0001');
select pg_temp.expect_error($$select public.create_plan('gangbang', null, now() + interval '1 day', '{}'::uuid[])$$, 'P0001');
-- A bad name from Apple or Google never stops the sign-up.
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into auth.users (id, raw_user_meta_data) values
  ('e5000000-0000-4000-8000-000000000005', '{"full_name": "Free Porn"}');
select pg_temp.assert_true((select display_name = 'New Eater' from public.profiles
  where id = 'e5000000-0000-4000-8000-000000000005'), 'a blocked sign-up name becomes the placeholder');
delete from auth.users where id = 'e5000000-0000-4000-8000-000000000005';

-- Ben reports ana's plan: he leaves it, and only people in it can report it.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
create temp table t_wf_plan as select public.create_plan('mystery dinner', null, now() + interval '1 day',
  array['b0000000-0000-4000-8000-000000000002']::uuid[]) as id;
grant select on t_wf_plan to authenticated;
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$select public.report_content('plan', (select id from t_wf_plan), 'spam')$$, 'P0002');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select public.report_content('plan', (select id from t_wf_plan), 'child_safety');
select pg_temp.assert_true((select count(*) = 0 from public.plans where id = (select id from t_wf_plan)),
  'a reported plan is gone for whoever reported it');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select public.invite_to_plan((select id from t_wf_plan), array['b0000000-0000-4000-8000-000000000002']::uuid[]);
select pg_temp.assert_true((select count(*) = 1 from public.plan_members where plan_id = (select id from t_wf_plan)),
  'and they can''t be added back');
reset role;
insert into public.app_admins (user_id) values ('d0000000-0000-4000-8000-000000000004') on conflict do nothing;
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select preview = 'mystery dinner' from public.admin_reports() where target_type = 'plan'),
  'admins see the plan''s title');
select public.admin_resolve('plan', (select id from t_wf_plan), 'a0000000-0000-4000-8000-000000000001', 'remove');

-- An admin can delete a reported plate's photos and small copies, and nobody else's.
reset role;
insert into storage.objects (bucket_id, name)
  select 'food-posts', 'b0000000-0000-4000-8000-000000000002/' || current_date || '/' || n
  from unnest(array['f0000000-0000-4000-8000-0000000000e1-food.jpg', 'f0000000-0000-4000-8000-0000000000e1-food-thumb.jpg', 'wf-other.jpg']) n;
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
delete from storage.objects where bucket_id = 'food-posts';
reset role;
select pg_temp.assert_true((select count(*) = 3 from storage.objects where name like 'b0000000%' and (name like '%e1-food%' or name like '%wf-other%')),
  'nothing can be deleted without a report');
insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason) values
  ('c0000000-0000-4000-8000-000000000003', 'post', 'f0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000002', 'sexual'),
  ('c0000000-0000-4000-8000-000000000003', 'profile', 'b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'hate');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select count(*) = 2 from public.admin_report_files('post', 'f0000000-0000-4000-8000-0000000000e1',
  'b0000000-0000-4000-8000-000000000002')), 'the photo and its small copy are listed');
delete from storage.objects where bucket_id = 'food-posts';
reset role;
select pg_temp.assert_true((select array_agg(name) = array['b0000000-0000-4000-8000-000000000002/' || current_date || '/wf-other.jpg']
  from storage.objects where name like 'b0000000%' and (name like '%e1-food%' or name like '%wf-other%')), 'only the reported plate''s files go');

-- Clearing a profile sends them back to picking a username.
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select public.admin_resolve('profile', 'b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'remove');
select pg_temp.assert_true((select username like 'eater\_%' and display_name = 'New Eater' from public.profiles
  where id = 'b0000000-0000-4000-8000-000000000002'), 'the name is cleared');
reset role;
update public.profiles set username = 'ben', display_name = 'Ben Ito' where id = 'b0000000-0000-4000-8000-000000000002';

-- Bans: only admins, never an admin; the person is signed out and hidden, and an unban puts them back.
insert into auth.sessions (user_id) values ('b0000000-0000-4000-8000-000000000002');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$select public.admin_ban('b0000000-0000-4000-8000-000000000002')$$, '42501');
select pg_temp.expect_error($$select public.admin_unban('b0000000-0000-4000-8000-000000000002')$$, '42501');
select pg_temp.expect_error($$select * from public.admin_bans()$$, '42501');
select pg_temp.expect_error($$select * from public.admin_report_files('post', gen_random_uuid(), gen_random_uuid())$$, '42501');
insert into public.posts (user_id, eaten_on, food_path) values
  (auth.uid(), current_date, auth.uid() || '/' || current_date || '/wf-ana-food.jpg');
select pg_temp.assert_true((select count(*) = 1 from public.posts where id = 'f0000000-0000-4000-8000-0000000000e1'), 'ana sees ben''s plate');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($$select public.admin_ban('d0000000-0000-4000-8000-000000000004')$$, 'P0001');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
create temp table t_ban_plan as select public.create_plan('ben''s dinner', null, now() + interval '1 day',
  array['a0000000-0000-4000-8000-000000000001']::uuid[]) as id;
grant select on t_ban_plan to authenticated;
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 1 from public.plans where id = (select id from t_ban_plan)), 'ana sees ben''s plan');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select public.admin_ban('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select array_agg(username) = array['ben'] from public.admin_bans()), 'the ban is listed');
select pg_temp.assert_true((select count(*) = 0 from public.admin_reports()
  where reported_user_id = 'b0000000-0000-4000-8000-000000000002'), 'a ban closes the reports on them');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 0 from public.posts where user_id = 'b0000000-0000-4000-8000-000000000002'), 'their plates are hidden');
select pg_temp.assert_true((select count(*) = 0 from public.profiles where username = 'ben'), 'and so is their profile');
select pg_temp.assert_true((select count(*) = 0 from public.plans where id = (select id from t_ban_plan)), 'and their plans');
select pg_temp.assert_true(not public.are_friends('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002'),
  'they are nobody''s foodie');
select pg_temp.assert_true((select count(*) = 0 from public.find_foodies_by_phone(array[encode(sha256('15550000002'), 'hex')])),
  'they can''t be found by number');
-- The pass their app still holds doesn't let them write.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$select public.create_plan('still here', null, now() + interval '1 day', '{}'::uuid[])$$, 'P0001');
select pg_temp.expect_error($$update public.posts set caption = 'still here' where user_id = auth.uid()$$, 'P0001');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values
  ('avatars', auth.uid() || '/a0000000-0000-4000-8000-00000000000a.jpg')$$, '42501');
reset role;
select pg_temp.assert_true((select banned_until > now() + interval '50 years' from auth.users
  where id = 'b0000000-0000-4000-8000-000000000002'), 'they can''t sign in');
select pg_temp.assert_true((select count(*) = 0 from auth.sessions
  where user_id = 'b0000000-0000-4000-8000-000000000002'), 'they are signed out');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select public.admin_unban('b0000000-0000-4000-8000-000000000002');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 1 from public.posts where id = 'f0000000-0000-4000-8000-0000000000e1'), 'an unban brings it back');
select pg_temp.assert_true((select count(*) = 1 from public.plans where id = (select id from t_ban_plan)), 'and the plan');

reset role;
delete from public.plans where id in (select id from t_ban_plan);
delete from public.content_reports where reported_user_id in ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
delete from public.posts where id = 'f0000000-0000-4000-8000-0000000000e1' or food_path like '%wf-ana-food.jpg';
delete from storage.objects where name like '%wf-other.jpg';
delete from public.app_admins where user_id = 'd0000000-0000-4000-8000-000000000004';
delete from public.friendships;
insert into public.friendships select * from saved_friendships_wf;
insert into public.user_blocks select * from saved_blocks_wf;
delete from net.calls;
