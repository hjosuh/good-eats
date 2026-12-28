-- Personal invite links: one code each, readable by anyone holding it, and nothing else to look up.
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true(public.my_invite_link() is null, 'no links go out until the page is up');
reset role;
select pg_temp.assert_true((select count(*) = 0 from private.invite_codes), 'and no codes are made');
insert into private.invite_site (url) values ('https://invites.example');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true(public.my_invite_link() ~ '^https://invites[.]example/ana-[0-9a-f]{12}$', 'a link names you and carries a code');
select pg_temp.assert_true(public.my_invite_link() = public.my_invite_link(), 'your link stays the same');
select pg_temp.expect_error('select * from private.invite_codes', '42501');
select set_config('test.code', right(public.my_invite_link(), 12), true);

select set_config('request.jwt.claim.sub', '', true);
set role anon;
select pg_temp.assert_true((select username = 'ana' from public.invite_from_code(current_setting('test.code'))),
  'anyone with the link can see who sent it');
select pg_temp.assert_true((select count(*) = 0 from public.invite_from_code('ana')), 'a username is not a code');
select pg_temp.assert_true((select count(*) = 0 from public.invite_from_code(null)), 'nor is nothing');
select pg_temp.expect_error('select public.my_invite_link()', '42501');
reset role;

insert into private.bans (user_id) values ('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 0 from public.invite_from_code(current_setting('test.code'))), 'a banned person''s link shows nothing');
delete from private.bans where user_id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set username = 'eater_a1b2c3' where id = 'c0000000-0000-4000-8000-000000000003';
select pg_temp.as_user('c0000000-0000-4000-8000-000000000003');
select pg_temp.assert_true(public.my_invite_link() is null, 'a placeholder username gets no link');
reset role;
update public.profiles set username = 'cyd' where id = 'c0000000-0000-4000-8000-000000000003';
delete from private.invite_codes;
delete from private.invite_site;
