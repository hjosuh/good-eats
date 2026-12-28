-- Personal invite links. A link has to show who it's from before anyone signs in, because Messages draws its preview
-- from the page behind it. So each foodie gets a random code: whoever holds the link can see that one username and
-- photo, and nobody can look people up by guessing usernames.
create table private.invite_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[0-9a-f]{12}$'),
  created_at timestamptz not null default now()
);
revoke all on private.invite_codes from public, anon, authenticated;

-- Where the invite page lives (invite-page/ in this repo). While this is empty the app sends the download page's link
-- instead, so links only go out once the page is up, and the page can move without an app update:
--   insert into private.invite_site (url) values ('https://…') on conflict (one) do update set url = excluded.url;
create table private.invite_site (
  one boolean primary key default true check (one),
  url text not null check (url ~ '^https://[a-z0-9.-]+$')
);
revoke all on private.invite_site from public, anon, authenticated;

-- Your own link, made the first time you ask. Null when there's no page yet or no real username to invite with.
create function public.my_invite_link()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  site text;
  name text;
  mine text;
begin
  select s.url into site from private.invite_site s;
  select p.username into name from public.profiles p
  where p.id = me and p.username not like 'eater\_%'
    and not exists (select 1 from private.bans x where x.user_id = p.id);
  if site is null or name is null then return null; end if;
  insert into private.invite_codes (user_id, code)
  values (me, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
  on conflict (user_id) do nothing;
  select c.code into mine from private.invite_codes c where c.user_id = me;
  return site || '/' || name || '-' || mine;
end;
$$;
revoke all on function public.my_invite_link() from public, anon, authenticated;
grant execute on function public.my_invite_link() to authenticated;

-- Who a link is from. The invite page and its picture ask this without anyone signed in.
create function public.invite_from_code(p_code text)
returns table (username text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.username, p.avatar_url
  from private.invite_codes c
  join public.profiles p on p.id = c.user_id
  where c.code = p_code
    and p.username not like 'eater\_%'
    and not exists (select 1 from private.bans x where x.user_id = p.id);
$$;
revoke all on function public.invite_from_code(text) from public, anon, authenticated;
grant execute on function public.invite_from_code(text) to anon, authenticated;
