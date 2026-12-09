-- The app removes the foodie link itself (friendships_delete_involved) and then calls block_foodie().
create or replace function public.block_foodie(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_user is null or p_user = me then
    raise exception 'you can''t block yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'that foodie isn''t here anymore' using errcode = 'P0002';
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
end;
$$;

revoke execute on function public.block_foodie(uuid) from public, anon;
grant execute on function public.block_foodie(uuid) to authenticated;

-- A block outranks any foodie link that's left, so posts, nudges, recs and shared lists stop at once.
create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a)
      )
  )
  and not exists (
    select 1 from public.user_blocks ub
    where (ub.blocker_id = a and ub.blocked_id = b) or (ub.blocker_id = b and ub.blocked_id = a)
  );
$$;

create policy friendships_hide_blocked on public.friendships
  as restrictive for select to authenticated
  using (
    not public.is_blocked_with(
      case when requester_id = (select auth.uid()) then addressee_id else requester_id end
    )
  );

create policy place_recs_hide_blocked on public.place_recs
  as restrictive for select to authenticated
  using (
    not public.is_blocked_with(
      case when sender_id = (select auth.uid()) then recipient_id else sender_id end
    )
  );
