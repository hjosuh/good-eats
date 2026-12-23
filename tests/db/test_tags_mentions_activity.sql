-- Setup: ana and ben are foodies; cyd is a stranger to both. Nobody has posted today except ana.
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[ben]', 'b0000000-0000-4000-8000-000000000002', 'ios'),
  ('ExponentPushToken[cyd]', 'c0000000-0000-4000-8000-000000000003', 'ios');
insert into public.posts (id, user_id, eaten_on, food_path, caption) values
  ('f1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', current_date,
   'a0000000-0000-4000-8000-000000000001/' || current_date || '/f1000000-0000-4000-8000-000000000001-food.jpg', 'ramen night');
insert into storage.objects (bucket_id, name) values
  ('food-posts', 'a0000000-0000-4000-8000-000000000001/' || current_date || '/f1000000-0000-4000-8000-000000000001-food.jpg');
delete from net.calls;

-- Ben can't see ana's plate before he posts.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 0 from public.posts where id = 'f1000000-0000-4000-8000-000000000001'),
  'a locked plate stays hidden');

-- Ana can tag ben (a foodie) but not cyd (a stranger), and ben can't tag himself onto her plate.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($$insert into public.post_tags (post_id, user_id) values
  ('f1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003')$$, '42501');
insert into public.post_tags (post_id, user_id) values
  ('f1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[ben]' and body -> 0 ->> 'title' = 'ana lima tagged you in a plate 🍽️'),
  'a tag pushes the tagged foodie');

-- Tagged, ben sees the plate and its photo without posting, and can comment on it.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 1 from public.posts where id = 'f1000000-0000-4000-8000-000000000001'),
  'a tagged foodie sees the plate');
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'food-posts'),
  'a tagged foodie sees the plate photo');
select pg_temp.assert_true((select count(*) = 1 from public.my_activity() where kind = 'tag'),
  'the tag is in the inbox');

-- Ben mentions ana (the owner, no extra push), cyd (a stranger, ignored) and a made-up name.
reset role;
delete from net.calls;
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
insert into public.post_comments (post_id, user_id, body) values
  ('f1000000-0000-4000-8000-000000000001', auth.uid(), 'so good @ana! bring @cyd and @nobody next time');
reset role;
select pg_temp.assert_true((select count(*) = 1 from public.comment_mentions), 'only people who can know the plate are mentioned');
select pg_temp.assert_true((select count(*) = 0 from net.calls where body -> 0 ->> 'to' = 'ExponentPushToken[cyd]'),
  'strangers are never pushed by a mention');
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true((select count(*) = 0 from public.comment_mentions), 'strangers see no mentions');

-- Dee is ana's foodie, so a mention of dee on ana's plate is recorded and pushed.
reset role;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'accepted');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[dee]', 'd0000000-0000-4000-8000-000000000004', 'android');
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
insert into public.post_comments (post_id, user_id, body) values
  ('f1000000-0000-4000-8000-000000000001', auth.uid(), '@Dee you have to try this');
reset role;
select pg_temp.assert_true((select count(*) = 1 from net.calls
  where body -> 0 ->> 'to' = 'ExponentPushToken[dee]' and body -> 0 ->> 'title' = 'ben ito mentioned you 💬'),
  'a mention pushes a foodie of the plate owner');

-- Ana's inbox: ben's comment (as a comment on her plate, not twice as a mention).
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 2 from public.my_activity() where kind = 'comment' and actor_name = 'Ben Ito'),
  'comments on your plate are in your inbox');
select pg_temp.assert_true((select count(*) = 0 from public.my_activity() where kind = 'mention'),
  'mentions on your own plate are not doubled');
select pg_temp.assert_true(public.activity_unread() >= 1, 'unread counts new items');
insert into public.activity_reads (user_id, seen_at) values (auth.uid(), now() + interval '1 second');
select pg_temp.assert_true(public.activity_unread() = 0, 'opening the inbox clears unread');

-- Ben can untag himself; then the plate is locked again.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
delete from public.post_tags where user_id = auth.uid();
select pg_temp.assert_true((select count(*) = 0 from public.posts where id = 'f1000000-0000-4000-8000-000000000001'),
  'untagging hides the plate again');

-- Contacts: ben finds ana by her hashed number; turning it off hides her; junk is ignored.
select pg_temp.assert_true((select count(*) = 1 from public.find_foodies_by_phone(array[
  encode(sha256(convert_to('15550000001', 'UTF8')), 'hex'), 'not-a-hash'])), 'contacts find people by hashed number');
-- Up to 18 foodies on one plate, added together or one at a time.
reset role;
insert into auth.users (id) select ('e' || lpad(n::text, 2, '0') || '00000-0000-4000-8000-000000000000')::uuid from generate_series(1, 19) n;
insert into public.friendships (requester_id, addressee_id, status)
  select 'a0000000-0000-4000-8000-000000000001', ('e' || lpad(n::text, 2, '0') || '00000-0000-4000-8000-000000000000')::uuid, 'accepted'
  from generate_series(1, 19) n;
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
delete from public.post_tags where post_id = 'f1000000-0000-4000-8000-000000000001';
select pg_temp.expect_error($$insert into public.post_tags (post_id, user_id)
  select 'f1000000-0000-4000-8000-000000000001', ('e' || lpad(n::text, 2, '0') || '00000-0000-4000-8000-000000000000')::uuid
  from generate_series(1, 19) n$$, 'P0001');
insert into public.post_tags (post_id, user_id)
  select 'f1000000-0000-4000-8000-000000000001', ('e' || lpad(n::text, 2, '0') || '00000-0000-4000-8000-000000000000')::uuid
  from generate_series(1, 18) n;
select pg_temp.assert_true((select count(*) = 18 from public.post_tags where post_id = 'f1000000-0000-4000-8000-000000000001'),
  'a plate holds 18 tags');
select pg_temp.expect_error($$insert into public.post_tags (post_id, user_id) values
  ('f1000000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000000')$$, 'P0001');
reset role;
delete from auth.users where id::text like 'e%-0000-4000-8000-000000000000';

reset role;
update public.profiles set findable_by_phone = false where id = 'a0000000-0000-4000-8000-000000000001';
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select count(*) = 0 from public.find_foodies_by_phone(array[
  encode(sha256(convert_to('15550000001', 'UTF8')), 'hex')])), 'people can opt out of being found');
select pg_temp.expect_error($$select * from public.find_foodies_by_phone(array(
  select encode(sha256(convert_to(n::text, 'UTF8')), 'hex') from generate_series(1, 1001) n))$$, 'P0001');
reset role;
update public.profiles set findable_by_phone = true;
delete from public.post_comments;
delete from public.posts;
delete from public.friendships;
delete from public.push_tokens;
delete from storage.objects;
delete from net.calls;
