-- "Ate with" tags, @mentions in comments, the activity inbox, and live feed updates.

-- ---------------------------------------------------------------------------------------------------------
-- "Ate with" tags. A plate's owner tags foodies who were at the meal (up to 10). A tagged foodie can see the
-- plate, its photos, comments and reactions without posting that day, gets a push, and can untag themselves.
-- ---------------------------------------------------------------------------------------------------------
create table public.post_tags (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_tags_user_idx on public.post_tags (user_id, created_at desc);
alter table public.post_tags enable row level security;
revoke all on public.post_tags from public, anon, authenticated;
grant select, insert, delete on public.post_tags to authenticated;

-- Definer helpers, so the posts and post_tags policies can refer to each other without recursing.
create or replace function public.is_tagged_in(p_post uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.post_tags t where t.post_id = p_post and t.user_id = (select auth.uid()));
$$;
create or replace function public.owns_post(p_post uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = p_post and p.user_id = (select auth.uid()));
$$;
revoke all on function public.is_tagged_in(uuid) from public, anon;
revoke all on function public.owns_post(uuid) from public, anon;
grant execute on function public.is_tagged_in(uuid) to authenticated;
grant execute on function public.owns_post(uuid) to authenticated;

create policy post_tags_select_visible on public.post_tags for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.owns_post(post_id)
    or exists (select 1 from public.posts p where p.id = post_id)
  );
create policy post_tags_insert_owner on public.post_tags for insert to authenticated
  with check (
    public.owns_post(post_id)
    and user_id <> (select auth.uid())
    and public.are_friends((select auth.uid()), user_id)
  );
create policy post_tags_delete_owner_or_self on public.post_tags for delete to authenticated
  using (user_id = (select auth.uid()) or public.owns_post(post_id));

create policy posts_select_tagged on public.posts for select to authenticated
  using (public.is_tagged_in(id));

create or replace function public.can_view_tagged_photo(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    join public.post_tags t on t.post_id = p.id
    where t.user_id = (select auth.uid()) and (p.food_path = p_name or p.selfie_path = p_name)
  );
$$;
revoke all on function public.can_view_tagged_photo(text) from public, anon;
grant execute on function public.can_view_tagged_photo(text) to authenticated;

create policy food_posts_select_tagged on storage.objects for select to authenticated
  using (bucket_id = 'food-posts' and public.can_view_tagged_photo(name));

create or replace function private.check_post_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.post_tags t where t.post_id = new.post_id) >= 10 then
    raise exception 'tag up to 10 foodies on a plate' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.check_post_tag() from public, anon, authenticated;
create trigger post_tags_check
  before insert on public.post_tags
  for each row execute function private.check_post_tag();

create or replace function private.notify_post_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  select p.user_id into owner_id from public.posts p where p.id = new.post_id;
  if owner_id is null then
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
create trigger post_tags_notify
  after insert on public.post_tags
  for each row execute function private.notify_post_tag();

-- ---------------------------------------------------------------------------------------------------------
-- @mentions. Up to 5 usernames per comment are recorded and pushed, but only for people who can already know
-- about the plate: its owner, the owner's foodies, and anyone tagged in it. Never across a block.
-- ---------------------------------------------------------------------------------------------------------
create table public.comment_mentions (
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_mentions_user_idx on public.comment_mentions (user_id, created_at desc);
alter table public.comment_mentions enable row level security;
revoke all on public.comment_mentions from public, anon, authenticated;
grant select on public.comment_mentions to authenticated;
create policy comment_mentions_select_own on public.comment_mentions for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.post_comments c where c.id = comment_id)
  );

create or replace function private.record_comment_mentions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  target uuid;
  pushed uuid[] := '{}';
begin
  select p.user_id into owner_id from public.posts p where p.id = new.post_id;
  if owner_id is null or position('@' in new.body) = 0 then
    return null;
  end if;

  for target in
    select pr.id
    from (
      select distinct lower(m[1]) as username
      from regexp_matches(new.body, '(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,24})', 'g') as m
      limit 5
    ) names
    join public.profiles pr on pr.username = names.username
  loop
    continue when target = new.user_id;
    continue when exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = target and b.blocked_id = new.user_id)
         or (b.blocker_id = new.user_id and b.blocked_id = target)
    );
    continue when not (
      target = owner_id
      or exists (select 1 from private.circle_of(owner_id) c(uid) where c.uid = target)
      or exists (select 1 from public.post_tags t where t.post_id = new.post_id and t.user_id = target)
    );
    insert into public.comment_mentions (comment_id, user_id, post_id)
      values (new.id, target, new.post_id)
      on conflict do nothing;
    -- The owner already gets "commented on your plate".
    if target <> owner_id then
      pushed := pushed || target;
    end if;
  end loop;

  if cardinality(pushed) > 0 then
    perform private.send_push_to(
      pushed,
      'responses',
      coalesce(private.display_name(new.user_id), 'someone') || ' mentioned you 💬',
      left(btrim(new.body), 120),
      jsonb_build_object('url', '/post/' || new.post_id, 'postId', new.post_id)
    );
  end if;
  return null;
exception when others then
  raise warning 'record_comment_mentions failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.record_comment_mentions() from public, anon, authenticated;
create trigger post_comments_mentions
  after insert on public.post_comments
  for each row execute function private.record_comment_mentions();

-- ---------------------------------------------------------------------------------------------------------
-- Activity inbox: everything that happened to you, newest first. It runs as the caller, so every row passes
-- the usual row-level security (blocked and reported content stays hidden).
-- ---------------------------------------------------------------------------------------------------------
create table public.activity_reads (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.activity_reads enable row level security;
revoke all on public.activity_reads from public, anon, authenticated;
grant select, insert, update on public.activity_reads to authenticated;
create policy activity_reads_own on public.activity_reads for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.my_activity(p_limit integer default 60)
returns table (
  kind text,
  key text,
  actor_id uuid,
  actor_username text,
  actor_name text,
  actor_avatar text,
  post_id uuid,
  place_id uuid,
  list_id uuid,
  title text,
  body text,
  emoji text,
  created_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  with me as (select (select auth.uid()) as id),
  items as (
    select 'reaction'::text as kind, r.post_id::text || ':' || r.user_id::text as key, r.user_id as actor_id,
      r.post_id, null::uuid as place_id, null::uuid as list_id, null::text as title,
      case when r.photo_path is null then null else 'with a selfie' end as body, r.emoji, r.created_at
    from public.post_reactions r
    join public.posts p on p.id = r.post_id
    where p.user_id = (select id from me) and r.user_id <> p.user_id
    union all
    select 'comment', c.id::text, c.user_id, c.post_id, null, null, null, left(c.body, 160), null, c.created_at
    from public.post_comments c
    join public.posts p on p.id = c.post_id
    where p.user_id = (select id from me) and c.user_id <> (select id from me)
    union all
    select 'mention', m.comment_id::text, c.user_id, m.post_id, null, null, null, left(c.body, 160), null, m.created_at
    from public.comment_mentions m
    join public.post_comments c on c.id = m.comment_id
    where m.user_id = (select id from me)
      and not exists (select 1 from public.posts p where p.id = m.post_id and p.user_id = (select id from me))
    union all
    select 'tag', t.post_id::text, p.user_id, t.post_id, null, null, null, p.caption, null, t.created_at
    from public.post_tags t
    join public.posts p on p.id = t.post_id
    where t.user_id = (select id from me)
    union all
    select 'request', f.id::text, f.requester_id, null, null, null, null, null, null, f.created_at
    from public.friendships f
    where f.addressee_id = (select id from me) and f.status = 'pending'
    union all
    select 'accepted', f.id::text, f.addressee_id, null, null, null, null, null, null, f.updated_at
    from public.friendships f
    where f.requester_id = (select id from me) and f.status = 'accepted'
    union all
    select 'rec', pr.id::text, pr.sender_id, null, pr.place_id, null, pl.name, pr.note, null, pr.created_at
    from public.place_recs pr
    join public.places pl on pl.id = pr.place_id
    where pr.recipient_id = (select id from me)
    union all
    select 'list', m.list_id::text, l.owner_id, null, null, m.list_id, l.title, null, l.emoji, m.created_at
    from public.place_list_members m
    join public.place_lists l on l.id = m.list_id
    where m.user_id = (select id from me) and l.owner_id <> (select id from me)
    union all
    select 'nudge', n.id::text, n.sender_id, null, null, null, null, n.kind, null, n.created_at
    from public.nudges n
    where n.recipient_id = (select id from me) and n.created_at > now() - interval '7 days'
  )
  select i.kind, i.key, i.actor_id, pr.username, coalesce(nullif(btrim(pr.display_name), ''), pr.username),
    pr.avatar_url, i.post_id, i.place_id, i.list_id, i.title, i.body, i.emoji, i.created_at
  from items i
  join public.profiles pr on pr.id = i.actor_id
  where not public.is_blocked_with(i.actor_id)
  order by i.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;
revoke all on function public.my_activity(integer) from public, anon;
grant execute on function public.my_activity(integer) to authenticated;

-- How many inbox items arrived since you last opened it (capped at 100).
create or replace function public.activity_unread()
returns integer language sql stable security invoker set search_path = '' as $$
  select count(*)::integer
  from public.my_activity(100) a
  where a.created_at > coalesce(
    (select r.seen_at from public.activity_reads r where r.user_id = (select auth.uid())),
    '-infinity'::timestamptz
  );
$$;
revoke all on function public.activity_unread() from public, anon;
grant execute on function public.activity_unread() to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Live feed: new plates, comments and reactions are sent to subscribed phones. Supabase Realtime checks each
-- row against the subscriber's row-level security, so nobody receives a plate they couldn't read.
-- ---------------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['posts', 'post_comments', 'post_reactions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Find friends from your contacts. The phone sends SHA-256 hashes of the numbers in its contacts (digits only,
-- with country code) and gets back the accounts whose sign-in number matches. Nothing sent is stored.
-- Anyone can turn this off for themselves (profiles.findable_by_phone), and each account can check at most
-- 3,000 numbers a day, so it can't be used to sweep the phone book.
-- ---------------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists findable_by_phone boolean not null default true;

create table private.contact_lookups (
  user_id uuid not null references public.profiles (id) on delete cascade,
  checked integer not null,
  created_at timestamptz not null default now()
);
create index contact_lookups_user_idx on private.contact_lookups (user_id, created_at desc);
-- Unreachable from the API (private schema), but RLS stays on as a second lock, as the SQL editor applies it.
-- find_foodies_by_phone runs as the table's owner, so it isn't affected.
alter table private.contact_lookups enable row level security;

create or replace function public.find_foodies_by_phone(p_hashes text[])
returns table (id uuid, username text, display_name text, avatar_url text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  clean text[];
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  clean := array(
    select distinct lower(h) from unnest(coalesce(p_hashes, '{}')) as h where h ~* '^[0-9a-f]{64}$'
  );
  if cardinality(clean) = 0 then
    return;
  end if;
  if cardinality(clean) > 1000 then
    raise exception 'too many numbers at once' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('contact_lookup:' || me::text, 0));
  if coalesce((
    select sum(l.checked) from private.contact_lookups l
    where l.user_id = me and l.created_at > now() - interval '1 day'
  ), 0) + cardinality(clean) > 3000 then
    raise exception 'you''ve checked a lot of contacts today. try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into private.contact_lookups (user_id, checked) values (me, cardinality(clean));

  return query
    select p.id, p.username, p.display_name, p.avatar_url
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id <> me
      and p.findable_by_phone
      and p.username not like 'eater\_%'
      and u.phone is not null
      and encode(sha256(convert_to(regexp_replace(u.phone, '\D', '', 'g'), 'UTF8')), 'hex') = any (clean)
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = p.id and b.blocked_id = me) or (b.blocker_id = me and b.blocked_id = p.id)
      )
    order by lower(coalesce(nullif(btrim(p.display_name), ''), p.username));
end;
$$;
revoke all on function public.find_foodies_by_phone(text[]) from public, anon;
grant execute on function public.find_foodies_by_phone(text[]) to authenticated;
