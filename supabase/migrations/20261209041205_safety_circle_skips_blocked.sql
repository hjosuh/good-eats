-- Blocked pairs drop out of each other's circle: taste matches, place foodies and new-plate pushes.
create or replace function private.circle_of(p_user uuid)
returns setof uuid language sql stable security definer set search_path to '' as $$
  select case when f.requester_id = p_user then f.addressee_id else f.requester_id end
  from public.friendships f
  where f.status = 'accepted'
    and (f.requester_id = p_user or f.addressee_id = p_user)
    and not exists (
      select 1 from public.user_blocks ub
      where (ub.blocker_id = f.requester_id and ub.blocked_id = f.addressee_id)
         or (ub.blocker_id = f.addressee_id and ub.blocked_id = f.requester_id)
    );
$$;

create or replace function private.notify_circle_of_post()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  eater text;
  circle uuid[];
  titles text[] := array[
    '%s just ate 🍽️',
    '%s is eating rn 👀',
    '%s posted a plate 📸',
    '%s is eating good 😋'
  ];
  teasers text[] := array[
    'post yours to peek 👀',
    'come see what''s on the plate',
    'tap before you get hungry',
    'you know you wanna see'
  ];
  title text;
  body text;
begin
  circle := array(select c.uid from private.circle_of(new.user_id) as c(uid));

  if cardinality(circle) = 0 then
    return new;
  end if;

  eater := coalesce(private.display_name(new.user_id), 'someone');
  title := format(titles[1 + floor(random() * array_length(titles, 1))::int], eater);
  body := case
    when nullif(trim(new.caption), '') is not null
      then '"' || lower(trim(new.caption)) || '" · ' || teasers[1]
    else teasers[1 + floor(random() * array_length(teasers, 1))::int]
  end;

  perform private.send_push(circle, title, body, jsonb_build_object('url', '/', 'postId', new.id));
  return new;
exception when others then
  raise warning 'notify_circle_of_post failed: %', sqlerrm;
  return new;
end;
$$;
