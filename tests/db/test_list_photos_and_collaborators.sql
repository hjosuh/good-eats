-- List photos, the two-collaborator limit, and who can take spots off a shared list. ana owns, ben and cyd help.
reset role;
create temp table saved_friendships_lists as select * from public.friendships;
create temp table saved_blocks_lists as select * from public.user_blocks;
delete from public.friendships;
delete from public.user_blocks;
insert into public.friendships (requester_id, addressee_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'accepted'),
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'accepted'),
  ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'accepted');
insert into public.places (id, source_id, name, lat, lng) values
  ('70000000-0000-4000-8000-0000000000a1', 'N710001', 'Lc One', 40.7, -74.0),
  ('70000000-0000-4000-8000-0000000000a2', 'N710002', 'Lc Two', 40.7, -74.0),
  ('70000000-0000-4000-8000-0000000000a3', 'N710003', 'Lc Three', 40.7, -74.0);
insert into storage.objects (bucket_id, name) values
  ('review-photos', 'a0000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-0000000000f1.jpg'),
  ('review-photos', 'b0000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-0000000000f2.jpg');

-- Photo: yours, uploaded, and only on lists you make.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.place_lists (id, title, visibility, photo_path) values
  ('70000000-0000-4000-8000-0000000000e1', 'date night', 'private',
   'a0000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-0000000000f1.jpg');
select pg_temp.assert_true((select cover_photo = photo_path and photo_path like 'a0000000%f1.jpg'
  from public.browse_lists('mine') where id = '70000000-0000-4000-8000-0000000000e1'), 'the list photo is its cover');
select pg_temp.expect_error($$update public.place_lists set photo_path =
  'b0000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-0000000000f2.jpg'
  where id = '70000000-0000-4000-8000-0000000000e1'$$, '23514');
select pg_temp.expect_error($$update public.place_lists set photo_path =
  'a0000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-0000000000f9.jpg'
  where id = '70000000-0000-4000-8000-0000000000e1'$$, '23514');

-- Two collaborators, not three.
insert into public.place_list_members (list_id, user_id) values
  ('70000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000002'),
  ('70000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($$insert into public.place_list_members (list_id, user_id) values
  ('70000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-000000000004')$$, 'P0001');
insert into public.place_list_items (list_id, place_id) values
  ('70000000-0000-4000-8000-0000000000e1', '70000000-0000-4000-8000-0000000000a1');

-- A collaborator adds, but takes off only their own.
select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
insert into public.place_list_items (list_id, place_id) values
  ('70000000-0000-4000-8000-0000000000e1', '70000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$insert into public.place_list_items (list_id, place_id, added_by) values
  ('70000000-0000-4000-8000-0000000000e1', '70000000-0000-4000-8000-0000000000a3',
   'a0000000-0000-4000-8000-000000000001')$$, '42501');
delete from public.place_list_items where place_id = '70000000-0000-4000-8000-0000000000a1';
select pg_temp.assert_true((select count(*) = 2 from public.place_list_items
  where list_id = '70000000-0000-4000-8000-0000000000e1'), 'a collaborator cannot remove the owner''s spot');
select pg_temp.expect_error($$update public.place_list_items set added_by = auth.uid()
  where place_id = '70000000-0000-4000-8000-0000000000a1'$$, '42501');
select pg_temp.assert_true((select not can_remove and has_place from public.browse_lists('mine',
  '70000000-0000-4000-8000-0000000000a1') where id = '70000000-0000-4000-8000-0000000000e1'), 'not theirs to remove');
select pg_temp.assert_true((select can_remove from public.browse_lists('mine',
  '70000000-0000-4000-8000-0000000000a2') where id = '70000000-0000-4000-8000-0000000000e1'), 'theirs to remove');

select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
delete from public.place_list_items where place_id = '70000000-0000-4000-8000-0000000000a2';
insert into public.place_list_items (list_id, place_id) values
  ('70000000-0000-4000-8000-0000000000e1', '70000000-0000-4000-8000-0000000000a3');
select pg_temp.assert_true((select count(*) = 3 from public.place_list_items
  where list_id = '70000000-0000-4000-8000-0000000000e1'), 'nor another collaborator''s');
delete from public.place_list_items where place_id = '70000000-0000-4000-8000-0000000000a3';
select pg_temp.assert_true((select count(*) = 2 from public.place_list_items
  where list_id = '70000000-0000-4000-8000-0000000000e1'), 'their own spot comes off');
update public.place_lists set title = 'mine now' where id = '70000000-0000-4000-8000-0000000000e1';

select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select title = 'date night' from public.place_lists
  where id = '70000000-0000-4000-8000-0000000000e1'), 'a collaborator cannot rename the list');
delete from public.place_list_items where place_id = '70000000-0000-4000-8000-0000000000a2';
select pg_temp.assert_true((select count(*) = 1 from public.place_list_items
  where list_id = '70000000-0000-4000-8000-0000000000e1'), 'the owner removes anything');

-- Blocking ends the sharing and frees the place.
select public.block_foodie('b0000000-0000-4000-8000-000000000002');
select pg_temp.assert_true((select array_agg(user_id) = array['c0000000-0000-4000-8000-000000000003'::uuid]
  from public.place_list_members where list_id = '70000000-0000-4000-8000-0000000000e1'), 'a block ends the sharing');
insert into public.place_list_members (list_id, user_id) values
  ('70000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-000000000004');

-- A reported list brings its photo.
reset role;
select pg_temp.assert_true((select array_agg(bucket || ':' || name) = array[
  'review-photos:a0000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-0000000000f1.jpg']
  from private.report_files('list', '70000000-0000-4000-8000-0000000000e1', null)), 'a reported list includes its photo');

delete from public.place_lists where id = '70000000-0000-4000-8000-0000000000e1';
delete from public.places where id::text like '70000000-%';
delete from storage.objects where name like '%/70000000-%';
delete from public.friendships;
delete from public.user_blocks;
insert into public.friendships select * from saved_friendships_lists;
insert into public.user_blocks select * from saved_blocks_lists;
