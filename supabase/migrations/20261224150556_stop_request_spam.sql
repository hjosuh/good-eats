-- Stops foodie request spam. Cancelling a request deletes its row, so the limits in 20261215010100 (which counted
-- rows) never tripped, and every re-add pushed the other person again.
--   * requests are counted from a private log that cancelling doesn't touch
--   * at most 3 requests a day to the same person
--   * at most one push a day to the same person for the same thing: requests, accepts, list invites and plate tags
--   * more request and accept lines, short enough for a lock screen

-- ---------------------------------------------------------------------------------------------------------------
-- Every request sent, and every push that is only worth sending once a day. Both are cleared after a day.
create table private.foodie_request_log (
  id bigint generated always as identity primary key,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index foodie_request_log_requester_idx on private.foodie_request_log (requester_id, created_at);
create index foodie_request_log_addressee_idx on private.foodie_request_log (addressee_id);
alter table private.foodie_request_log enable row level security;
revoke all on private.foodie_request_log from public, anon, authenticated;

create table private.alert_log (
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null,
  sent_at timestamptz not null default now(),
  primary key (sender_id, recipient_id, topic)
);
create index alert_log_recipient_idx on private.alert_log (recipient_id);
alter table private.alert_log enable row level security;
revoke all on private.alert_log from public, anon, authenticated;

-- Requests from the last day count, and don't push again.
insert into private.foodie_request_log (requester_id, addressee_id, created_at)
  select f.requester_id, f.addressee_id, f.created_at from public.friendships f
  where f.created_at > now() - interval '1 day';
insert into private.alert_log (sender_id, recipient_id, topic, sent_at)
  select f.requester_id, f.addressee_id, 'request', f.created_at from public.friendships f
  where f.created_at > now() - interval '1 day';

-- True the first time in a day that this sender alerts this person about this topic. The primary key makes it hold
-- when several arrive at once.
create or replace function private.first_alert_today(p_sender uuid, p_recipient uuid, p_topic text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.alert_log a
  where a.sender_id = p_sender and a.recipient_id = p_recipient and a.topic = p_topic
    and a.sent_at <= now() - interval '1 day';
  insert into private.alert_log (sender_id, recipient_id, topic)
    values (p_sender, p_recipient, p_topic) on conflict do nothing;
  return found;
end;
$$;
revoke all on function private.first_alert_today(uuid, uuid, text) from public, anon, authenticated;

create or replace function private.clear_spam_logs()
returns void language sql security definer set search_path = '' as $$
  delete from private.foodie_request_log where created_at <= now() - interval '1 day';
  delete from private.alert_log where sent_at <= now() - interval '1 day';
$$;
revoke all on function private.clear_spam_logs() from public, anon, authenticated;

-- Scheduled with pg_cron where it exists (Supabase); local test databases skip this.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $c$select cron.schedule('clear-spam-logs', '17 * * * *', 'select private.clear_spam_logs()')$c$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Foodie requests: 30 an hour, 100 a day, and 3 a day to the same person, whether or not they were cancelled.
create or replace function private.check_foodie_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- The role the API signed the caller in as; unlike current_user, it isn't changed by security definer.
  from_app boolean := coalesce(current_setting('role', true), '') in ('authenticated', 'anon');
begin
  -- This runs before the insert policy, so without this the errors below would tell anyone about others' requests.
  if from_app and (select auth.uid()) is distinct from new.requester_id then
    raise exception 'you can only send your own requests' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('foodie_request:' || new.requester_id::text, 0));
  if exists (
    select 1 from public.friendships f
    where f.requester_id = new.addressee_id and f.addressee_id = new.requester_id
  ) then
    raise exception 'they already asked you. accept their request instead.' using errcode = 'P0001';
  end if;
  if (
    select count(*) from private.foodie_request_log l
    where l.requester_id = new.requester_id and l.addressee_id = new.addressee_id
      and l.created_at > now() - interval '1 day'
  ) >= 3 then
    raise exception 'you''ve asked them a few times already. try again tomorrow.' using errcode = 'P0001';
  end if;
  if (
    select count(*) from private.foodie_request_log l
    where l.requester_id = new.requester_id and l.created_at > now() - interval '1 hour'
  ) >= 30 or (
    select count(*) from private.foodie_request_log l
    where l.requester_id = new.requester_id and l.created_at > now() - interval '1 day'
  ) >= 100 then
    raise exception 'that''s a lot of requests. try again in a bit.' using errcode = 'P0001';
  end if;
  -- The app can't pick its own dates: an old one would bring the reminder push forward.
  if from_app then
    new.created_at := now();
    new.updated_at := now();
  end if;
  insert into private.foodie_request_log (requester_id, addressee_id) values (new.requester_id, new.addressee_id);
  return new;
end;
$$;
revoke all on function private.check_foodie_request() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Request and accept pushes: a title picked at random, once a day per pair. Keep titles under about 30 characters
-- after the name, or the lock screen cuts them off.
create or replace function private.notify_foodie_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  asks text[] := array[
    '%s thinks you''re a real foodie 👀',
    '%s wants a seat at your table 🍽️',
    '%s heard you have good taste 😋',
    '%s wants to see your plates 🍜',
    '%s is hungry for your plates 🤤',
    '%s wants to swap bites 🍕',
    '%s says you left no crumbs 💅',
    '%s thinks your taste is bussin 🔥',
    '%s needs your food lore 📖',
    '%s has fomo over your food 😭',
    '%s said let them cook 🧑‍🍳',
    '%s is in their foodie era ✨',
    '%s rates your taste 10/10 💯',
    '%s brought snacks. let them in 🍿',
    '%s is manifesting your fries 🕯️',
    '%s picked you. no cap 🧢',
    '%s is giving foodie bestie 💖',
    '%s is offering +100 aura 🗿',
    '%s would share their last nugget 🍗',
    '%s sent this mid bite 🌯',
    '%s has zero chill and two forks 🍴',
    '%s is lowkey obsessed w ur lunch 🥪'
  ];
  accepts text[] := array[
    '%s accepted your foodie request 🎉',
    '%s accepted. we are so back 🔥',
    '%s accepted. huge W 🏆',
    '%s accepted. bestie unlocked 🔓',
    '%s accepted. +100 aura 🗿',
    '%s accepted. no crumbs left 💅'
  ];
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    if private.first_alert_today(new.requester_id, new.addressee_id, 'request') then
      perform private.send_push_to(
        array[new.addressee_id],
        'circle',
        format(
          asks[1 + floor(random() * array_length(asks, 1))::int],
          coalesce(private.display_name(new.requester_id), 'someone')
        ),
        'new foodie request. tap to accept or decline',
        jsonb_build_object('url', '/manage')
      );
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    if private.first_alert_today(new.addressee_id, new.requester_id, 'accept') then
      perform private.send_push_to(
        array[new.requester_id],
        'circle',
        format(
          accepts[1 + floor(random() * array_length(accepts, 1))::int],
          coalesce(private.display_name(new.addressee_id), 'someone')
        ),
        'you''re foodies now. you''ll see each other''s plates',
        jsonb_build_object('url', '/foodie/' || new.addressee_id)
      );
    end if;
  end if;
  return null;
exception when others then
  raise warning 'notify_foodie_request failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.notify_foodie_request() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- A reminder counts as that day's request push, so cancelling and asking again right after one stays quiet. Same as
-- 20261223081856 apart from the alert_log insert.
create or replace function private.send_request_reminders()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select f.addressee_id, array_agg(f.id) as ids, count(*) as waiting,
      (array_agg(private.display_name(f.requester_id) order by f.created_at desc))[1] as newest
    from public.friendships f
    where f.status = 'pending'
      and f.created_at between now() - interval '30 days' and now() - interval '1 day'
      and not exists (select 1 from private.request_reminders d where d.friendship_id = f.id)
      and exists (select 1 from public.push_tokens t where t.user_id = f.addressee_id)
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = f.addressee_id and b.blocked_id = f.requester_id)
           or (b.blocker_id = f.requester_id and b.blocked_id = f.addressee_id)
      )
    group by f.addressee_id
  loop
    insert into private.request_reminders (friendship_id) select unnest(r.ids) on conflict do nothing;
    insert into private.alert_log (sender_id, recipient_id, topic)
      select f.requester_id, f.addressee_id, 'request' from public.friendships f where f.id = any(r.ids)
      on conflict (sender_id, recipient_id, topic) do update set sent_at = now();
    perform private.send_push_to(
      array[r.addressee_id],
      'circle',
      case when r.waiting = 1
        then coalesce(r.newest, 'someone') || ' is waiting on you 🤝'
        else coalesce(r.newest, 'someone') || ' and ' || (r.waiting - 1) || ' more are waiting on you 🤝'
      end,
      'accept to see each other''s plates',
      jsonb_build_object('url', '/manage')
    );
  end loop;
end;
$$;
revoke all on function private.send_request_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- List invites and plate tags could be removed and added again the same way. Same as 20261209200456 and
-- 20261215010200 apart from the once-a-day check.
create or replace function private.notify_list_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  list public.place_lists%rowtype;
begin
  select * into list from public.place_lists l where l.id = new.list_id;
  if not private.first_alert_today(list.owner_id, new.user_id, 'list:' || new.list_id) then
    return null;
  end if;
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
revoke all on function private.notify_list_member() from public, anon, authenticated;

create or replace function private.notify_post_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  select p.user_id into owner_id from public.posts p where p.id = new.post_id;
  if owner_id is null or not private.first_alert_today(owner_id, new.user_id, 'tag:' || new.post_id) then
    return null;
  end if;
  perform private.send_push_to(
    array[new.user_id],
    'responses',
    coalesce(private.display_name(owner_id), 'a foodie') || ' tagged you in a plate 🍽️',
    'you ate together · tap to see it',
    jsonb_build_object('url', '/post/' || new.post_id, 'postId', new.post_id)
  );
  return null;
exception when others then
  raise warning 'notify_post_tag failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.notify_post_tag() from public, anon, authenticated;
