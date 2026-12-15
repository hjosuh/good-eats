-- Circle and plate controls from the Dec 15 audit:
--   * rate limits on foodie requests and comments
--   * a request to someone who already asked you is refused with a hint to accept theirs
--   * pushes for new foodie requests and accepted ones, behind a new "foodie requests" switch
--   * plate_preview, so a plate link you can't see yet says "post to see it" instead of "deleted"
--   * "just ate" pushes open that plate
--   * you can remove your own reaction (and its selfie)

-- ---------------------------------------------------------------------------------------------------------
-- Foodie requests: at most 30 an hour and 100 a day per sender, and none to someone who already asked you.
-- ---------------------------------------------------------------------------------------------------------
create or replace function private.check_foodie_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('foodie_request:' || new.requester_id::text, 0));
  if exists (
    select 1 from public.friendships f
    where f.requester_id = new.addressee_id and f.addressee_id = new.requester_id
  ) then
    raise exception 'they already asked you. accept their request instead.' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.friendships f
    where f.requester_id = new.requester_id and f.created_at > now() - interval '1 hour'
  ) >= 30 or (
    select count(*) from public.friendships f
    where f.requester_id = new.requester_id and f.created_at > now() - interval '1 day'
  ) >= 100 then
    raise exception 'that''s a lot of requests. try again in a bit.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.check_foodie_request() from public, anon, authenticated;

drop trigger if exists friendships_check_request on public.friendships;
create trigger friendships_check_request
  before insert on public.friendships
  for each row execute function private.check_foodie_request();

-- ---------------------------------------------------------------------------------------------------------
-- Comments: at most 10 a minute and 300 a day per person.
-- ---------------------------------------------------------------------------------------------------------
create or replace function private.check_comment_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('comment_rate:' || new.user_id::text, 0));
  if (
    select count(*) from public.post_comments c
    where c.user_id = new.user_id and c.created_at > now() - interval '1 minute'
  ) >= 10 or (
    select count(*) from public.post_comments c
    where c.user_id = new.user_id and c.created_at > now() - interval '1 day'
  ) >= 300 then
    raise exception 'slow down a little. try again in a minute.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.check_comment_rate() from public, anon, authenticated;

drop trigger if exists post_comments_check_rate on public.post_comments;
create trigger post_comments_check_rate
  before insert on public.post_comments
  for each row execute function private.check_comment_rate();

-- ---------------------------------------------------------------------------------------------------------
-- A "foodie requests" push switch, then pushes for new and accepted requests.
-- ---------------------------------------------------------------------------------------------------------
alter table public.notification_prefs add column if not exists circle boolean not null default true;

create or replace function private.send_push_to(
  p_user_ids uuid[], p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted uuid[];
begin
  if p_kind not in ('posts', 'nudges', 'responses', 'recs', 'circle') then
    raise exception 'unknown notification kind: %', p_kind;
  end if;

  wanted := array(
    select x.uid
    from unnest(p_user_ids) as x(uid)
    where not exists (
      select 1 from public.notification_prefs np
      where np.user_id = x.uid
        and not case p_kind
          when 'posts' then np.posts
          when 'nudges' then np.nudges
          when 'responses' then np.responses
          when 'circle' then np.circle
          else np.recs
        end
    )
  );

  if cardinality(wanted) = 0 then
    return;
  end if;

  perform private.send_push(wanted, p_title, p_body, p_data);
end;
$$;
revoke all on function private.send_push_to(uuid[], text, text, text, jsonb) from public, anon, authenticated;

create or replace function private.notify_foodie_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.send_push_to(
      array[new.addressee_id],
      'circle',
      coalesce(private.display_name(new.requester_id), 'someone') || ' wants to be foodies 🤝',
      'tap to accept or decline',
      jsonb_build_object('url', '/manage')
    );
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform private.send_push_to(
      array[new.requester_id],
      'circle',
      coalesce(private.display_name(new.addressee_id), 'someone') || ' accepted your foodie request 🎉',
      'you''ll see each other''s plates now',
      jsonb_build_object('url', '/foodie/' || new.addressee_id)
    );
  end if;
  return null;
exception when others then
  raise warning 'notify_foodie_request failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.notify_foodie_request() from public, anon, authenticated;

drop trigger if exists friendships_notify on public.friendships;
create trigger friendships_notify
  after insert or update of status on public.friendships
  for each row execute function private.notify_foodie_request();

-- ---------------------------------------------------------------------------------------------------------
-- plate_preview: what a link to a plate can show you. 'visible' when you can open it, 'locked' when it's a
-- foodie's plate from a day you haven't posted yet (with who and which day, which the push already told
-- you), and 'missing' otherwise. Strangers and blocked pairs get 'missing', so nothing leaks to them.
-- ---------------------------------------------------------------------------------------------------------
create or replace function public.plate_preview(p_post uuid)
returns table (state text, author_id uuid, author_name text, eaten_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  plate public.posts%rowtype;
begin
  if me is null then
    return query select 'missing'::text, null::uuid, null::text, null::date;
    return;
  end if;
  select * into plate from public.posts p where p.id = p_post;
  if not found then
    return query select 'missing'::text, null::uuid, null::text, null::date;
    return;
  end if;
  if plate.user_id = me then
    return query select 'visible'::text, plate.user_id, private.display_name(plate.user_id), plate.eaten_on;
    return;
  end if;
  if not public.are_friends(me, plate.user_id) then
    return query select 'missing'::text, null::uuid, null::text, null::date;
    return;
  end if;
  return query select
    case when public.has_posted_today(plate.eaten_on) then 'visible' else 'locked' end,
    plate.user_id,
    private.display_name(plate.user_id),
    plate.eaten_on;
end;
$$;
revoke all on function public.plate_preview(uuid) from public, anon;
grant execute on function public.plate_preview(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- "just ate" pushes open the plate itself (the app shows "post to see it" until you've posted that day).
-- Same as 20261209200456 apart from the url.
-- ---------------------------------------------------------------------------------------------------------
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
  utc_today date := (timezone('utc', now()))::date;
begin
  if new.backdated or new.eaten_on < utc_today - 1 or new.eaten_on > utc_today + 1 then
    return new;
  end if;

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

  perform private.send_push_to(circle, 'posts', title, body,
    jsonb_build_object('url', '/post/' || new.id, 'postId', new.id));
  return new;
exception when others then
  raise warning 'notify_circle_of_post failed: %', sqlerrm;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Reactions can be removed by the person who left them. The app deletes the selfie file too.
-- ---------------------------------------------------------------------------------------------------------
grant delete on public.post_reactions to authenticated;
drop policy if exists reactions_delete_own on public.post_reactions;
create policy reactions_delete_own on public.post_reactions
  for delete to authenticated using (user_id = (select auth.uid()));
