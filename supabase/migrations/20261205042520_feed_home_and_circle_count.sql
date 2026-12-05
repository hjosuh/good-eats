-- Feed is now the home tab ("/"), and the locked feed can say how many friends posted today.

create or replace function public.circle_posted_today(d date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct p.user_id)::integer
  from public.posts p
  where p.eaten_on = d
    and p.user_id <> (select auth.uid())
    and public.are_friends((select auth.uid()), p.user_id);
$$;

revoke all on function public.circle_posted_today(date) from public, anon;
grant execute on function public.circle_posted_today(date) to authenticated;

create or replace function private.notify_circle_of_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  select array_agg(case when f.requester_id = new.user_id then f.addressee_id else f.requester_id end)
    into circle
  from public.friendships f
  where f.status = 'accepted'
    and (f.requester_id = new.user_id or f.addressee_id = new.user_id);

  if circle is null then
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

revoke all on function private.notify_circle_of_post() from public, anon, authenticated;
