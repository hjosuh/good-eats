-- Notification settings: a foodie can switch off pushes for new plates, nudges, comments & reactions, and
-- recs & lists. Everything stays on until they say otherwise (no row means all on).
--
-- This is enforced here, not on the phone, so a switched-off alert never leaves the server and the choice
-- holds on every device a foodie is signed in on. Senders are never told what a recipient has switched off.

create table public.notification_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  posts boolean not null default true,
  nudges boolean not null default true,
  responses boolean not null default true,
  recs boolean not null default true
);
alter table public.notification_prefs enable row level security;

create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_prefs_insert_own on public.notification_prefs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_prefs_update_own on public.notification_prefs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.notification_prefs from public, anon, authenticated;
grant select, insert, update on public.notification_prefs to authenticated;

-- send_push, minus anyone who switched this kind of notification off.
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
  if p_kind not in ('posts', 'nudges', 'responses', 'recs') then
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

-- New plates: skipped for plates added after the fact, and for anyone with plate alerts off.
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
  -- A plate logged late isn't "just ate" news. The date window also catches an old date sent without the
  -- flag, while still covering today in every time zone.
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

  perform private.send_push_to(circle, 'posts', title, body, jsonb_build_object('url', '/', 'postId', new.id));
  return new;
exception when others then
  raise warning 'notify_circle_of_post failed: %', sqlerrm;
  return new;
end;
$$;

-- Nudges respect the recipient's nudge setting (the sender still sees a normal send).
create or replace function public.send_nudge(p_recipient uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  message text;
begin
  if me is null then
    raise exception 'not signed in';
  end if;

  if not public.are_friends(me, p_recipient) then
    raise exception 'you can only nudge foodies in your circle';
  end if;

  message := case p_kind
    when 'whatcha_eating' then 'what are you eating rn? 👀'
    when 'eat_reminder' then 'don''t forget to eat 🍽️'
    when 'water' then 'drink some water 💧'
    when 'pics' then 'pics or it didn''t happen 📸'
    when 'lets_eat' then 'let''s grab food? 🍜'
  end;
  if message is null then
    raise exception 'unknown nudge';
  end if;

  -- Serialise taps on the same pair so rapid-fire nudges cannot slip past the limit together.
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_recipient::text, 0));

  if (
    select count(*) from public.nudges n
    where n.sender_id = me
      and n.recipient_id = p_recipient
      and n.created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'easy, 10 nudges a minute max';
  end if;

  insert into public.nudges (sender_id, recipient_id, kind) values (me, p_recipient, p_kind);

  perform private.send_push_to(
    array[p_recipient],
    'nudges',
    coalesce(private.display_name(me), 'someone') || ' nudged you 👉',
    message,
    jsonb_build_object('url', '/capture', 'nudge', p_kind)
  );
end;
$$;

-- Shared lists and sent recs follow the recs & lists setting.
create or replace function private.notify_list_member()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  list public.place_lists%rowtype;
begin
  select * into list from public.place_lists l where l.id = new.list_id;
  perform private.send_push_to(
    array[new.user_id],
    'recs',
    coalesce(private.display_name(list.owner_id), 'a foodie') || ' shared a list with you',
    lower(btrim(coalesce(list.emoji || ' ', '') || list.title)) || ' · add your spots',
    jsonb_build_object('url', '/list/' || list.id)
  );
  return null;
exception when others then
  raise warning 'notify_list_member failed: %', sqlerrm;
  return null;
end;
$$;

create or replace function public.send_place_rec(p_place uuid, p_recipients uuid[], p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  targets uuid[];
  place_name text;
  clean_note text := nullif(left(btrim(coalesce(p_note, '')), 140), '');
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_recipients), 0) = 0 then
    raise exception 'pick a foodie to send it to' using errcode = 'P0001';
  end if;
  if cardinality(p_recipients) > 20 then
    raise exception 'send to up to 20 foodies at a time' using errcode = 'P0001';
  end if;

  select p.name into place_name from public.places p where p.id = p_place;
  if place_name is null then
    raise exception 'that spot doesn''t exist anymore' using errcode = 'P0002';
  end if;

  select array_agg(distinct r) into targets
  from unnest(p_recipients) as r
  where r <> me and public.are_friends(me, r);
  if targets is null then
    raise exception 'you can only send recs to your foodies' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('send_place_rec:' || me::text, 0));
  if (
    select count(*) from public.place_recs pr where pr.sender_id = me and pr.created_at > now() - interval '1 hour'
  ) + cardinality(targets) > 60 then
    raise exception 'you''ve sent a lot of recs, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.place_recs (sender_id, recipient_id, place_id, note)
  select me, t, p_place, clean_note from unnest(targets) as t;

  begin
    perform private.send_push_to(
      targets,
      'recs',
      coalesce(private.display_name(me), 'a foodie') || ' sent you a rec 📍',
      lower(place_name) || coalesce(' · "' || lower(clean_note) || '"', ''),
      jsonb_build_object('url', '/place/' || p_place)
    );
  exception when others then
    raise warning 'send_place_rec push failed: %', sqlerrm;
  end;

  return cardinality(targets);
end;
$$;

-- Comments on your plate. Nothing for your own comments or across a block, and a burst of comments from
-- one foodie on one plate buzzes once.
create or replace function private.notify_post_comment()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  post_owner uuid;
begin
  select p.user_id into post_owner from public.posts p where p.id = new.post_id;

  if post_owner is null or post_owner = new.user_id or exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = post_owner and b.blocked_id = new.user_id)
       or (b.blocker_id = new.user_id and b.blocked_id = post_owner)
  ) then
    return null;
  end if;

  if exists (
    select 1 from public.post_comments c
    where c.post_id = new.post_id
      and c.user_id = new.user_id
      and c.id <> new.id
      and c.created_at > now() - interval '30 seconds'
  ) then
    return null;
  end if;

  perform private.send_push_to(
    array[post_owner],
    'responses',
    coalesce(private.display_name(new.user_id), 'someone') || ' commented on your plate 💬',
    left(btrim(new.body), 120),
    jsonb_build_object('url', '/post/' || new.post_id, 'postId', new.post_id)
  );
  return null;
exception when others then
  raise warning 'notify_post_comment failed: %', sqlerrm;
  return null;
end;
$$;

-- Reactions on your plate, selfie or not. Reactions can't be removed, so this is at most two pushes per
-- foodie per plate: the reaction, then a selfie added to it later.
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

revoke all on function private.notify_post_comment() from public, anon, authenticated;
revoke all on function private.notify_post_reaction() from public, anon, authenticated;

create trigger post_comments_notify
  after insert on public.post_comments
  for each row execute function private.notify_post_comment();

create trigger post_reactions_notify
  after insert or update of photo_path on public.post_reactions
  for each row execute function private.notify_post_reaction();
