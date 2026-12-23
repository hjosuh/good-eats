-- "Ate with" tags: up to 18 foodies on a plate (was 10).
create or replace function private.check_post_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.post_tags t where t.post_id = new.post_id) >= 18 then
    raise exception 'tag up to 18 foodies on a plate' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.check_post_tag() from public, anon, authenticated;
