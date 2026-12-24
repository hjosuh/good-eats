-- Pop-out profile photos: a plain .jpg the profile names, and a transparent .webp beside it.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into storage.objects (bucket_id, name) values
  ('avatars', 'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.jpg'),
  ('avatars', 'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.webp'),
  ('avatars', 'a0000000-0000-4000-8000-000000000001/77777777-7777-4777-8777-777777777777.jpg');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values
  ('avatars', 'a0000000-0000-4000-8000-000000000001/77777777-7777-4777-8777-777777777777.webp')$$, '42501');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values
  ('avatars', 'b0000000-0000-4000-8000-000000000002/77777777-7777-4777-8777-777777777777-pop.webp')$$, '42501');
update public.profiles set avatar_url = 'a0000000-0000-4000-8000-000000000001/77777777-7777-4777-8777-777777777777.jpg'
  where id = auth.uid();
update public.profiles set avatar_url = 'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.jpg'
  where id = auth.uid();
select pg_temp.expect_error($$update public.profiles set avatar_url =
  'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.webp' where id = auth.uid()$$, '23514');
reset role;
select pg_temp.assert_true((select array_agg(name order by name) = array[
    'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.jpg',
    'a0000000-0000-4000-8000-000000000001/66666666-6666-4666-8666-666666666666-pop.webp']
  from private.report_files('profile', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001')),
  'taking down a reported profile photo covers both files');
update public.profiles set avatar_url = null where id = 'a0000000-0000-4000-8000-000000000001';
delete from storage.objects where bucket_id = 'avatars';
