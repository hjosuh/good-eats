create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
end;
$$;
create function pg_temp.expect_error(statement text, expected_state text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected_state then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE % for %', expected_state, statement;
end;
$$;
-- Signs in as a user for the statements that follow.
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p::text, true);
end;
$$;

-- Four people with finished profiles: ana, ben, cyd and dee.
insert into auth.users (id, phone) values
  ('a0000000-0000-4000-8000-000000000001', '15550000001'),
  ('b0000000-0000-4000-8000-000000000002', '15550000002'),
  ('c0000000-0000-4000-8000-000000000003', null),
  ('d0000000-0000-4000-8000-000000000004', '447700900004');
update public.profiles set username = 'ana', display_name = 'Ana Lima' where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set username = 'ben', display_name = 'Ben Ito' where id = 'b0000000-0000-4000-8000-000000000002';
update public.profiles set username = 'cyd', display_name = 'Cy Dorn' where id = 'c0000000-0000-4000-8000-000000000003';
update public.profiles set username = 'dee', display_name = 'Dee' where id = 'd0000000-0000-4000-8000-000000000004';
