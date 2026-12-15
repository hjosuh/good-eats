-- Only the person a foodie request was sent to can accept it.
--
-- friendships_update_involved let either side change any column, so whoever sent a request could set it to
-- accepted themselves (and see the other person's plates), or point the row at someone else entirely.
-- Now the only update allowed is the addressee turning a pending request into an accepted one, and the two
-- people on a row can never change.

drop policy if exists "friendships_update_involved" on public.friendships;

create policy friendships_accept_as_addressee on public.friendships
  for update to authenticated
  using ((select auth.uid()) = addressee_id and status = 'pending')
  with check ((select auth.uid()) = addressee_id and status = 'accepted');

create or replace function private.keep_friendship_pair()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id then
    raise exception 'a foodie request can''t be moved to someone else' using errcode = '42501';
  end if;
  if old.status = 'accepted' and new.status <> 'accepted' then
    raise exception 'remove the foodie instead' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.keep_friendship_pair() from public, anon, authenticated;

drop trigger if exists friendships_keep_pair on public.friendships;
create trigger friendships_keep_pair
  before update on public.friendships
  for each row execute function private.keep_friendship_pair();
