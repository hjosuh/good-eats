-- Reactions can be removed again (20261210223341_reactions_can_be_removed), so removing one and reacting
-- again would push the plate owner every time. This remembers which reaction pushes went out, so it stays
-- at most two pushes per foodie per plate: the reaction, then a selfie added to it later.
create table private.reaction_pushes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('reaction', 'selfie')),
  primary key (post_id, user_id, kind)
);
revoke all on private.reaction_pushes from public, anon, authenticated;

-- Reactions already on plates were pushed when they were made.
insert into private.reaction_pushes (post_id, user_id, kind)
select r.post_id, r.user_id, k.kind
from public.post_reactions r
cross join lateral (values ('reaction'), ('selfie')) as k (kind)
where k.kind = 'reaction' or r.photo_path is not null
on conflict do nothing;

create or replace function private.notify_post_reaction()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  post_owner uuid;
begin
  if tg_op = 'UPDATE' then
    -- Only a selfie newly added to an emoji-only reaction is news, and one added moments after the emoji is
    -- the same reaction the first push already covered.
    if old.photo_path is not null or new.photo_path is null or old.created_at > now() - interval '2 minutes' then
      return null;
    end if;
  end if;

  select p.user_id into post_owner from public.posts p where p.id = new.post_id;

  if post_owner is null or post_owner = new.user_id or exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = post_owner and b.blocked_id = new.user_id)
       or (b.blocker_id = new.user_id and b.blocked_id = post_owner)
  ) then
    return null;
  end if;

  -- A reaction removed and made again (or a selfie re-added) was already news once.
  insert into private.reaction_pushes (post_id, user_id, kind)
  values (new.post_id, new.user_id, case when tg_op = 'INSERT' then 'reaction' else 'selfie' end)
  on conflict do nothing;
  if not found then
    return null;
  end if;
  -- A reaction that arrives with its selfie covers the selfie too.
  if tg_op = 'INSERT' and new.photo_path is not null then
    insert into private.reaction_pushes (post_id, user_id, kind)
    values (new.post_id, new.user_id, 'selfie')
    on conflict do nothing;
  end if;

  perform private.send_push_to(
    array[post_owner],
    'responses',
    coalesce(private.display_name(new.user_id), 'someone') || ' reacted to your plate ' || new.emoji,
    case when new.photo_path is null then 'tap to see it' else 'with a selfie 📸 · tap to peek' end,
    jsonb_build_object('url', '/post/' || new.post_id, 'postId', new.post_id)
  );
  return null;
exception when others then
  raise warning 'notify_post_reaction failed: %', sqlerrm;
  return null;
end;
$$;

revoke all on function private.notify_post_reaction() from public, anon, authenticated;
