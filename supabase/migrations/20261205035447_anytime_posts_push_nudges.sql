-- Post whenever you eat (no daily window), push "they ate" to your circle, and nudges.

create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Posts: many per day, keyed by the poster's local date
-- ---------------------------------------------------------------------------
alter table public.posts drop constraint if exists posts_user_day_unique;
alter table public.posts rename column window_date to eaten_on;
alter index if exists public.posts_window_date_idx rename to posts_eaten_on_idx;
create index if not exists posts_user_eaten_on_idx on public.posts (user_id, eaten_on);

-- SQL function bodies are stored as text, so the column rename needs a re-create.
create or replace function public.has_posted_today(d date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.posts p
    where p.user_id = (select auth.uid())
      and p.eaten_on = d
  );
$$;

drop function if exists public.ensure_daily_window(date);
drop table if exists public.daily_windows;

-- ---------------------------------------------------------------------------
-- Push tokens (Expo)
-- ---------------------------------------------------------------------------
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now(),
  constraint push_tokens_expo_format check (token ~ '^Expo(nent)?PushToken\[.+\]$')
);
create index push_tokens_user_id_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
grant select, delete on public.push_tokens to authenticated;

create policy "push_tokens_select_own"
  on public.push_tokens for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "push_tokens_delete_own"
  on public.push_tokens for delete to authenticated
  using ((select auth.uid()) = user_id);

-- A device token can move between accounts (sign out / sign in), so writes go through this RPC.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, (select auth.uid()), p_platform, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Expo push sender (not exposed through the API)
-- ---------------------------------------------------------------------------
create or replace function private.send_push(p_user_ids uuid[], p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
begin
  -- Expo accepts at most 100 messages per request.
  for batch in
    select jsonb_agg(msg)
    from (
      select
        jsonb_build_object(
          'to', t.token,
          'title', p_title,
          'body', p_body,
          'sound', 'default',
          'data', p_data
        ) as msg,
        (row_number() over (order by t.token) - 1) / 100 as grp
      from public.push_tokens t
      where t.user_id = any (p_user_ids)
    ) m
    group by grp
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
  end loop;
end;
$$;

revoke all on function private.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;

create or replace function private.display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(coalesce(nullif(trim(p.display_name), ''), p.username))
  from public.profiles p
  where p.id = p_user;
$$;

revoke all on function private.display_name(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- "they ate" notification to the poster's circle
-- ---------------------------------------------------------------------------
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

  perform private.send_push(circle, title, body, jsonb_build_object('url', '/friends', 'postId', new.id));
  return new;
exception when others then
  -- Never block a post because a notification failed.
  raise warning 'notify_circle_of_post failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function private.notify_circle_of_post() from public, anon, authenticated;

create trigger posts_notify_circle
  after insert on public.posts
  for each row execute function private.notify_circle_of_post();

-- ---------------------------------------------------------------------------
-- Nudges
-- ---------------------------------------------------------------------------
create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('whatcha_eating', 'eat_reminder', 'water', 'pics', 'lets_eat')),
  created_at timestamptz not null default now(),
  constraint nudges_no_self check (sender_id <> recipient_id)
);
create index nudges_recipient_idx on public.nudges (recipient_id, created_at desc);
create index nudges_pair_idx on public.nudges (sender_id, recipient_id, created_at desc);

alter table public.nudges enable row level security;
grant select on public.nudges to authenticated;

create policy "nudges_select_involved"
  on public.nudges for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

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
    raise exception 'you can only nudge people in your circle';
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

  if exists (
    select 1 from public.nudges n
    where n.sender_id = me
      and n.recipient_id = p_recipient
      and n.created_at > now() - interval '1 minute'
  ) then
    raise exception 'easy, you just nudged them';
  end if;

  insert into public.nudges (sender_id, recipient_id, kind) values (me, p_recipient, p_kind);

  perform private.send_push(
    array[p_recipient],
    coalesce(private.display_name(me), 'someone') || ' nudged you 👉',
    message,
    jsonb_build_object('url', '/capture', 'nudge', p_kind)
  );
end;
$$;

revoke all on function public.send_nudge(uuid, text) from public, anon;
grant execute on function public.send_nudge(uuid, text) to authenticated;
