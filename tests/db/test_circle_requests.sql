-- Foodie requests: only the addressee can accept, and nobody can repoint a request.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
insert into public.friendships (requester_id, addressee_id) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
update public.friendships set status = 'accepted' where requester_id = auth.uid();
select pg_temp.assert_true((select status = 'pending' from public.friendships where requester_id = auth.uid()),
  'the sender cannot accept their own request');
select pg_temp.assert_true(not public.are_friends(auth.uid(), 'b0000000-0000-4000-8000-000000000002'),
  'a self-accept does not make foodies');
update public.friendships set addressee_id = 'c0000000-0000-4000-8000-000000000003' where requester_id = auth.uid();
select pg_temp.assert_true((select addressee_id = 'b0000000-0000-4000-8000-000000000002' from public.friendships
  where requester_id = auth.uid()), 'the sender cannot repoint a request');

select pg_temp.as_user('b0000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($$update public.friendships set requester_id = 'c0000000-0000-4000-8000-000000000003'
  where addressee_id = auth.uid()$$, '42501');
update public.friendships set status = 'accepted' where addressee_id = auth.uid();
select pg_temp.assert_true(public.are_friends(auth.uid(), 'a0000000-0000-4000-8000-000000000001'),
  'the addressee can accept');
update public.friendships set status = 'pending' where addressee_id = auth.uid();
select pg_temp.assert_true(public.are_friends(auth.uid(), 'a0000000-0000-4000-8000-000000000001'),
  'an accepted request cannot be turned back into a pending one');
reset role;
delete from public.friendships;
