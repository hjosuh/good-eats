-- One reminder per unanswered foodie request, and admins see a reported plate's photos only while it's reported.
reset role;
-- No signed-in user, so requests keep the old dates given here.
select set_config('request.jwt.claim.sub', '', true);
create temp table saved_friendships_reminders as select * from public.friendships;
delete from public.friendships;
delete from private.foodie_request_log;
delete from private.alert_log;
delete from net.calls;
insert into public.push_tokens (user_id, token, platform) values
  ('b0000000-0000-4000-8000-000000000002', 'ExponentPushToken[ben-reminder]', 'ios');
insert into public.friendships (requester_id, addressee_id, status, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'pending', now() - interval '3 days'),
  ('c0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'pending', now() - interval '2 days'),
  ('d0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000002', 'pending', now() - interval '1 hour'),
  ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'pending', now() - interval '3 days');
select pg_temp.assert_true((select count(*) = 3 and bool_and(position('%s' in body->0->>'title') = 0
    and body->0->>'body' = 'new foodie request. tap to accept or decline' and body->0->'data'->>'url' = '/manage')
  from net.calls), 'every new request to someone with a phone sends one push that says what it is');
delete from net.calls;
select private.send_request_reminders();
select pg_temp.assert_true((select count(*) = 1 from net.calls), 'several waiting requests share one push');
select pg_temp.assert_true((select body->0->>'title' like 'cy dorn and 1 more are waiting%' from net.calls),
  'the reminder names the newest and leaves out a request under a day old');
select pg_temp.assert_true((select count(*) = 2 from private.request_reminders),
  'someone without a phone to push to is not marked as reminded');
select private.send_request_reminders();
select pg_temp.assert_true((select count(*) = 1 from net.calls), 'a request is only reminded about once');

insert into public.posts (id, user_id, eaten_on, food_path, selfie_path) values
  ('f0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', current_date, 'rp/food.jpg', 'rp/selfie.jpg'),
  ('f0000000-0000-4000-8000-0000000000d2', 'a0000000-0000-4000-8000-000000000001', current_date, 'rp/other.jpg', null);
insert into storage.objects (bucket_id, name) values
  ('food-posts', 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-food.jpg'),
  ('food-posts', 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-selfie.jpg'),
  ('food-posts', 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-other.jpg');
update public.posts set food_path = 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-food.jpg',
  selfie_path = 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-selfie.jpg'
  where id = 'f0000000-0000-4000-8000-0000000000d1';
update public.posts set food_path = 'a0000000-0000-4000-8000-000000000001/2026-01-01/rp-other.jpg'
  where id = 'f0000000-0000-4000-8000-0000000000d2';
insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason) values
  ('b0000000-0000-4000-8000-000000000002', 'post', 'f0000000-0000-4000-8000-0000000000d1',
   'a0000000-0000-4000-8000-000000000001', 'sexual');
insert into public.app_admins (user_id) values ('d0000000-0000-4000-8000-000000000004') on conflict do nothing;

select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select count(*) = 0 from storage.objects where name like '%/rp-%'),
  'a stranger who is not an admin sees no photos');
select pg_temp.as_user('d0000000-0000-4000-8000-000000000004');
select pg_temp.assert_true((select count(*) = 2 from storage.objects where name like '%/rp-%'),
  'an admin sees the reported plate''s photos and no others');
select pg_temp.assert_true((select selfie like '%rp-selfie.jpg' from public.admin_reports()
  where target_id = 'f0000000-0000-4000-8000-0000000000d1'), 'the queue returns the selfie');
select public.admin_resolve('post', 'f0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'dismiss');
select pg_temp.assert_true((select count(*) = 0 from storage.objects where name like '%/rp-%'),
  'closing the report closes the photos again');

reset role;
delete from public.content_reports where target_id = 'f0000000-0000-4000-8000-0000000000d1';
delete from public.posts where id in ('f0000000-0000-4000-8000-0000000000d1', 'f0000000-0000-4000-8000-0000000000d2');
delete from storage.objects where name like '%/rp-%';
delete from public.app_admins where user_id = 'd0000000-0000-4000-8000-000000000004';
delete from public.push_tokens where token = 'ExponentPushToken[ben-reminder]';
delete from public.friendships;
insert into public.friendships select * from saved_friendships_reminders;
delete from net.calls;
