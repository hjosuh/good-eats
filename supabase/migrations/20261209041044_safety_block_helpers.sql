-- True when the signed-in user and p_user have blocked each other in either direction.
create or replace function public.is_blocked_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_user)
       or (b.blocker_id = p_user and b.blocked_id = (select auth.uid()))
  );
$$;

-- True when p_user has blocked the signed-in user.
create or replace function public.has_blocked_me(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks b
    where b.blocker_id = p_user and b.blocked_id = (select auth.uid())
  );
$$;

revoke execute on function public.is_blocked_with(uuid) from public, anon;
grant execute on function public.is_blocked_with(uuid) to authenticated;
revoke execute on function public.has_blocked_me(uuid) from public, anon;
grant execute on function public.has_blocked_me(uuid) to authenticated;
