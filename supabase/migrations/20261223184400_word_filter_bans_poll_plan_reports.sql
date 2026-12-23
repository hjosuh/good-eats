-- What the app stores ask of apps where people post: a filter on what can be written, a way to report everything
-- (polls and plans too), removing the photos along with whatever was removed, and a way to remove a person.

-- ---------------------------------------------------------------------------------------------------------------
-- Word filter. Slurs, sexual terms, threats and child-safety terms are refused before anything is saved. Ordinary
-- swearing is fine. Each row is a regular expression matched against whole words, so "spotted dick", "broccoli rape"
-- and "slutty brownies" all pass. Add or remove rows any time; no app update is needed.
create table private.blocked_terms (
  pattern text primary key,
  category text not null check (category in ('hate', 'sexual', 'threat', 'child_safety'))
);
revoke all on private.blocked_terms from public, anon, authenticated;
insert into private.blocked_terms (pattern, category) values
  ('nigg(er|a)s?', 'hate'),
  ('faggots?|fags?', 'hate'),
  ('kikes?', 'hate'),
  ('spics?(?! (and|n|&) span)', 'hate'),
  ('chinks?(?! in)', 'hate'),
  ('gooks?', 'hate'),
  ('wetbacks?', 'hate'),
  ('beaners?', 'hate'),
  ('(rag|towel)heads?', 'hate'),
  ('trann(y|ies)', 'hate'),
  ('retard(s|ed)?', 'hate'),
  ('heil hitler|sieg heil|white power|gas the jews', 'hate'),
  ('porn(o|hub|star|stars)?|hentai|onlyfans', 'sexual'),
  ('cunts?|sluts?|whores?|puss(y|ies)', 'sexual'),
  ('cum ?shots?|jizz|gang ?bang(s|ed)?', 'sexual'),
  ('(blow|hand|rim) ?jobs?', 'sexual'),
  ('dick ?pics?|send (me )?(ur |your )?nudes?', 'sexual'),
  ('rapists?|raped|rape (you|u|her|him|them)', 'threat'),
  ('kill (yourself|urself|your self|ur self)|kys', 'threat'),
  ('i( wi|'')?ll (kill|shoot|stab) (you|u|her|him|them)', 'threat'),
  ('p(a)?edos?|p(a)?edophil(e|es|ia)', 'child_safety'),
  ('child ?porn|kiddie ?porn|csam|jailbait|lolicon', 'child_safety');

-- True when the text has a blocked term. It's checked as written and again with look-alike characters undone, so
-- "f4gg0t" and "f@ggot" are caught too. Underscores count as spaces for usernames.
create function private.has_blocked_term(p_text text)
returns boolean language sql stable security definer set search_path = '' as $$
  with forms as (
    select replace(lower(replace(coalesce(p_text, ''), '’', '''')), '_', ' ') as written
  )
  select exists (
    select 1 from forms f, private.blocked_terms t
    where f.written ~ ('\m(' || t.pattern || ')\M')
       or translate(f.written, '013457@$!', 'oieastasi') ~ ('\m(' || t.pattern || ')\M')
  );
$$;
revoke all on function private.has_blocked_term(text) from public, anon, authenticated;

-- Refuses a row when any of the columns named in the trigger has a blocked term. An edit is only checked for the
-- columns it changes.
create function private.reject_blocked_terms()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  col text;
  fresh jsonb := to_jsonb(new);
  old_row jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
begin
  foreach col in array tg_argv loop
    if (fresh ->> col) is distinct from (old_row ->> col) and private.has_blocked_term(fresh ->> col) then
      raise exception 'that has words we don''t allow on good eats. try rewording it.' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.reject_blocked_terms() from public, anon, authenticated;

create trigger posts_word_filter before insert or update on public.posts
  for each row execute function private.reject_blocked_terms('caption', 'dish', 'location_name', 'location_address');
create trigger places_word_filter before insert or update on public.places
  for each row execute function private.reject_blocked_terms('name', 'address');
create trigger post_comments_word_filter before insert or update on public.post_comments
  for each row execute function private.reject_blocked_terms('body');
create trigger place_reviews_word_filter before insert or update on public.place_reviews
  for each row execute function private.reject_blocked_terms('body', 'dishes');
create trigger place_lists_word_filter before insert or update on public.place_lists
  for each row execute function private.reject_blocked_terms('title', 'description');
create trigger place_list_items_word_filter before insert or update on public.place_list_items
  for each row execute function private.reject_blocked_terms('note');
create trigger place_recs_word_filter before insert or update on public.place_recs
  for each row execute function private.reject_blocked_terms('note');
create trigger polls_word_filter before insert or update on public.polls
  for each row execute function private.reject_blocked_terms('question');
create trigger plans_word_filter before insert or update on public.plans
  for each row execute function private.reject_blocked_terms('title');

-- Names: the same check when someone picks one. A name that arrives from Apple or Google at sign-up (no signed-in
-- user yet) is swapped for the placeholder instead, so the sign-up itself never fails.
create function private.profile_word_filter()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    if tg_op = 'INSERT' and private.has_blocked_term(new.display_name) then
      new.display_name := 'New Eater';
    end if;
    return new;
  end if;
  if (tg_op = 'INSERT' or new.username is distinct from old.username) and private.has_blocked_term(new.username)
     or (tg_op = 'INSERT' or new.display_name is distinct from old.display_name) and private.has_blocked_term(new.display_name)
  then
    raise exception 'that name has words we don''t allow on good eats. try another.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.profile_word_filter() from public, anon, authenticated;
create trigger profiles_word_filter before insert or update on public.profiles
  for each row execute function private.profile_word_filter();

-- ---------------------------------------------------------------------------------------------------------------
-- Bans. A banned person is signed out and can't sign back in, and everyone else stops seeing them and everything
-- they posted. Nothing is deleted, so lifting a ban puts it all back.
create table private.bans (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  banned_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
revoke all on private.bans from public, anon, authenticated;

create or replace function public.is_blocked_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_user)
       or (b.blocker_id = p_user and b.blocked_id = (select auth.uid()))
  ) or exists (select 1 from private.bans x where x.user_id = p_user);
$$;

-- Decides whose profile is hidden from you: people who blocked you, and anyone banned (except from themselves).
create or replace function public.has_blocked_me(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks b
    where b.blocker_id = p_user and b.blocked_id = (select auth.uid())
  ) or (
    p_user is distinct from (select auth.uid())
    and exists (select 1 from private.bans x where x.user_id = p_user)
  );
$$;

-- Foodies only count while neither is banned. This also takes someone banned out of place pages, pushes, taste matches,
-- shared lists and tagged photos.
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
  )
  and not exists (select 1 from private.bans x where x.user_id in (a, b));
$$;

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
    )
    and not exists (select 1 from private.bans x where x.user_id in (f.requester_id, f.addressee_id));
$$;

-- A poll or plan is hidden while whoever made it is banned, and for good from anyone who reported it.
create or replace function public.in_poll(p_poll uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_members m join public.polls p on p.id = m.poll_id
    where m.poll_id = p_poll and m.user_id = (select auth.uid())
      and not exists (select 1 from private.bans x where x.user_id = p.creator_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = m.user_id and cr.target_type = 'poll' and cr.target_id = p.id
      )
  );
$$;

create or replace function public.in_plan(p_plan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.plan_members m join public.plans p on p.id = m.plan_id
    where m.plan_id = p_plan and m.user_id = (select auth.uid())
      and not exists (select 1 from private.bans x where x.user_id = p.creator_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = m.user_id and cr.target_type = 'plan' and cr.target_id = p.id
      )
  );
$$;

-- Someone who reported a plan can't be added back to it.
create or replace function public.invite_to_plan(p_plan uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  added uuid[];
  title text;
begin
  if not public.in_plan(p_plan) then
    raise exception 'you''re not in this plan' using errcode = '42501';
  end if;
  if (select count(*) from public.plan_members m where m.plan_id = p_plan) + cardinality(p_members) > 21 then
    raise exception 'a plan can have up to 20 foodies' using errcode = '23514';
  end if;
  with ins as (
    insert into public.plan_members (plan_id, user_id)
      select p_plan, x from (select distinct x from unnest(p_members) x) s
      where s.x <> me and public.are_friends(me, s.x) and not public.is_blocked_with(s.x)
        and not exists (
          select 1 from public.content_reports cr
          where cr.reporter_id = s.x and cr.target_type = 'plan' and cr.target_id = p_plan
        )
    on conflict do nothing
    returning user_id
  )
  select array_agg(user_id) into added from ins;
  select p.title into title from public.plans p where p.id = p_plan;
  if coalesce(cardinality(added), 0) > 0 then
    perform private.send_push_to(
      added, 'plans',
      coalesce(private.display_name(me), 'a foodie') || ' added you to a plan: ' || lower(title),
      'are you in? 🍽️',
      jsonb_build_object('url', '/plan/' || p_plan)
    );
  end if;
end;
$$;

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
      and not exists (select 1 from private.bans x where x.user_id = p.id)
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

create or replace function public.can_view_tagged_photo(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    join public.post_tags t on t.post_id = p.id
    where t.user_id = (select auth.uid()) and (p.food_path = p_name or p.selfie_path = p_name)
      and not exists (select 1 from private.bans x where x.user_id = p.user_id)
  );
$$;

-- Deleting a session doesn't cancel the hour-long pass the app already holds, so a banned person's writes are refused
-- until it runs out, whether they come straight to a table or through a function.
create function private.reject_banned()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.bans x where x.user_id = (select auth.uid())) then
    raise exception 'this account has been banned from good eats.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_banned() from public, anon, authenticated;
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'posts', 'post_comments', 'post_reactions', 'post_tags', 'friendships', 'nudges', 'places',
    'place_ratings', 'place_reviews', 'review_votes', 'place_lists', 'place_list_items', 'place_list_members',
    'place_recs', 'polls', 'poll_members', 'poll_votes', 'plans', 'plan_members', 'content_reports', 'push_tokens'
  ] loop
    execute format(
      'create trigger a_reject_banned before insert or update on public.%I for each row execute function private.reject_banned()', t
    );
  end loop;
end;
$$;
create policy uploads_not_banned on storage.objects as restrictive for insert to authenticated
  with check (not public.is_blocked_with((select auth.uid())));
create policy upload_changes_not_banned on storage.objects as restrictive for update to authenticated
  using (not public.is_blocked_with((select auth.uid())));

create function public.admin_ban(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user) then
    raise exception 'admins can''t be banned' using errcode = 'P0001';
  end if;
  insert into private.bans (user_id, banned_by) values (p_user, (select auth.uid())) on conflict do nothing;
  update auth.users set banned_until = now() + interval '100 years' where id = p_user;
  delete from auth.sessions where user_id = p_user;
  delete from public.push_tokens where user_id = p_user;
  update public.content_reports set status = 'actioned', reviewed_at = now()
    where reported_user_id = p_user and status = 'open';
end;
$$;
revoke all on function public.admin_ban(uuid) from public, anon;
grant execute on function public.admin_ban(uuid) to authenticated;

create function public.admin_unban(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from private.bans where user_id = p_user;
  update auth.users set banned_until = null where id = p_user;
end;
$$;
revoke all on function public.admin_unban(uuid) from public, anon;
grant execute on function public.admin_unban(uuid) to authenticated;

create function public.admin_bans()
returns table (user_id uuid, name text, username text, banned_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select b.user_id, coalesce(private.display_name(b.user_id), p.username), p.username, b.created_at
    from private.bans b join public.profiles p on p.id = b.user_id
    order by b.created_at desc;
end;
$$;
revoke all on function public.admin_bans() from public, anon;
grant execute on function public.admin_bans() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Reports: polls and plans can be reported by the people in them, and "puts a child at risk" is its own reason.
alter table public.content_reports drop constraint content_reports_target_type_check;
alter table public.content_reports add constraint content_reports_target_type_check
  check (target_type in ('post', 'comment', 'reaction', 'review', 'list', 'profile', 'poll', 'plan'));
alter table public.content_reports drop constraint content_reports_reason_check;
alter table public.content_reports add constraint content_reports_reason_check
  check (reason in ('spam', 'harassment', 'hate', 'sexual', 'child_safety', 'violence', 'self_harm', 'other'));

create or replace function public.report_content(
  p_type text,
  p_target uuid,
  p_reason text,
  p_details text default null,
  p_user uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  author uuid;
  clean_details text := nullif(left(btrim(coalesce(p_details, '')), 500), '');
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_reason is null
     or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'child_safety', 'violence', 'self_harm', 'other') then
    raise exception 'pick a reason' using errcode = '22023';
  end if;

  author := case p_type
    when 'post' then (select p.user_id from public.posts p where p.id = p_target)
    when 'comment' then (select c.user_id from public.post_comments c where c.id = p_target)
    when 'reaction' then (select r.user_id from public.post_reactions r where r.post_id = p_target and r.user_id = p_user)
    when 'review' then (select v.user_id from public.place_reviews v where v.id = p_target)
    when 'list' then (select l.owner_id from public.place_lists l where l.id = p_target)
    when 'profile' then (select pr.id from public.profiles pr where pr.id = p_target)
    when 'poll' then (select po.creator_id from public.polls po where po.id = p_target and public.in_poll(po.id))
    when 'plan' then (select pn.creator_id from public.plans pn where pn.id = p_target and public.in_plan(pn.id))
  end;
  if author is null then
    raise exception 'that isn''t here anymore' using errcode = 'P0002';
  end if;
  if author = me then
    raise exception 'you can''t report your own stuff' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_content:' || me::text, 0));
  if (
    select count(*) from public.content_reports cr
    where cr.reporter_id = me and cr.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'you''ve sent a lot of reports, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason, details)
  values (me, p_type, p_target, author, p_reason, clean_details)
  on conflict (reporter_id, target_type, target_id, reported_user_id) do update
    set reason = excluded.reason, details = excluded.details, status = 'open', created_at = now(), reviewed_at = null;

  -- Reported things disappear for whoever reported them. For a poll or plan that means leaving it.
  if p_type = 'poll' then
    delete from public.poll_votes where poll_id = p_target and user_id = me;
    delete from public.poll_members where poll_id = p_target and user_id = me;
  elsif p_type = 'plan' then
    delete from public.plan_members where plan_id = p_target and user_id = me;
  end if;

  begin
    perform private.send_push(
      array(select a.user_id from public.app_admins a),
      'good eats: new report',
      p_type || ' reported for ' || replace(p_reason, '_', ' '),
      jsonb_build_object('report', true)
    );
  exception when others then
    raise warning 'report_content push failed: %', sqlerrm;
  end;
end;
$$;
revoke execute on function public.report_content(text, uuid, text, text, uuid) from public, anon;
grant execute on function public.report_content(text, uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Photos behind a report, including a plate's small copies and the selfies people reacted with. Only files in their
-- owner's own folder count, so a report can never reach someone else's photo.
create function private.report_files(p_type text, p_target uuid, p_user uuid)
returns table (bucket text, name text)
language sql stable security definer set search_path = '' as $$
  with plate as (
    select f.path from public.posts p, unnest(array[p.food_path, p.selfie_path]) f(path)
    where p_type = 'post' and p.id = p_target and f.path is not null
      and split_part(f.path, '/', 1) = p.user_id::text
  )
  select 'food-posts', plate.path from plate
  union all
  select 'food-posts', case when plate.path ~* '\.jpe?g$'
    then regexp_replace(plate.path, '\.jpe?g$', '-thumb.jpg', 'i') else plate.path || '-thumb.jpg' end
  from plate
  union all
  select 'post-reactions', r.photo_path from public.post_reactions r
  where r.post_id = p_target and r.photo_path is not null and split_part(r.photo_path, '/', 1) = r.user_id::text
    and (p_type = 'post' or (p_type = 'reaction' and r.user_id = p_user))
  union all
  select 'review-photos', f.path from public.place_reviews v, unnest(v.photos) f(path)
  where p_type = 'review' and v.id = p_target and split_part(f.path, '/', 1) = v.user_id::text
  union all
  select 'avatars', pr.avatar_url from public.profiles pr
  where p_type = 'profile' and pr.id = p_target and pr.avatar_url is not null;
$$;
revoke all on function private.report_files(text, uuid, uuid) from public, anon, authenticated;

create function public.admin_report_files(p_type text, p_target uuid, p_user uuid)
returns table (bucket text, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query select f.bucket, f.name from private.report_files(p_type, p_target, p_user) f;
end;
$$;
revoke all on function public.admin_report_files(text, uuid, uuid) from public, anon;
grant execute on function public.admin_report_files(text, uuid, uuid) to authenticated;

-- An app admin can open, and now delete, a photo while there's an open report on what it belongs to.
create or replace function public.can_moderate_photo(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when public.is_app_admin() then exists (
    select 1 from public.content_reports cr
    cross join lateral private.report_files(cr.target_type, cr.target_id, cr.reported_user_id) f
    where cr.status = 'open' and f.bucket = p_bucket and f.name = p_name
  ) else false end;
$$;

drop policy if exists reported_photos_select_admin on storage.objects;
create policy reported_photos_select_admin on storage.objects for select to authenticated
  using (
    bucket_id in ('food-posts', 'post-reactions', 'review-photos', 'avatars')
    and public.can_moderate_photo(bucket_id, name)
  );
create policy reported_photos_delete_admin on storage.objects for delete to authenticated
  using (
    bucket_id in ('food-posts', 'post-reactions', 'review-photos', 'avatars')
    and public.can_moderate_photo(bucket_id, name)
  );

-- The queue, now with polls, plans, and the photo on a reported review or profile.
create or replace function public.admin_reports()
returns table (
  target_type text, target_id uuid, reported_user_id uuid, reported_name text, reasons text[], details text[],
  reports integer, first_reported timestamptz, preview text, photo text, selfie text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select cr.target_type, cr.target_id, cr.reported_user_id,
      coalesce(private.display_name(cr.reported_user_id), 'someone'),
      array_agg(distinct cr.reason), array_remove(array_agg(cr.details), null),
      count(*)::integer, min(cr.created_at),
      case cr.target_type
        when 'post' then (select coalesce(p.caption, '(no caption)') from public.posts p where p.id = cr.target_id)
        when 'comment' then (select c.body from public.post_comments c where c.id = cr.target_id)
        when 'review' then (select rv.body from public.place_reviews rv where rv.id = cr.target_id)
        when 'list' then (select l.title from public.place_lists l where l.id = cr.target_id)
        when 'poll' then (select po.question from public.polls po where po.id = cr.target_id)
        when 'plan' then (select pn.title from public.plans pn where pn.id = cr.target_id)
        when 'reaction' then (
          select r.emoji || case when r.photo_path is not null then ' (selfie)' else '' end from public.post_reactions r
          where r.post_id = cr.target_id and r.user_id = cr.reported_user_id
        )
        else (select '@' || pr.username from public.profiles pr where pr.id = cr.reported_user_id)
      end,
      case cr.target_type
        when 'post' then (select p.food_path from public.posts p where p.id = cr.target_id)
        when 'reaction' then (
          select r.photo_path from public.post_reactions r
          where r.post_id = cr.target_id and r.user_id = cr.reported_user_id
        )
        when 'review' then (select rv.photos[1] from public.place_reviews rv where rv.id = cr.target_id)
        when 'profile' then (select pr.avatar_url from public.profiles pr where pr.id = cr.target_id)
        else null
      end,
      case when cr.target_type = 'post' then (select p.selfie_path from public.posts p where p.id = cr.target_id) end
    from public.content_reports cr
    where cr.status = 'open'
    group by cr.target_type, cr.target_id, cr.reported_user_id
    order by count(*) desc, min(cr.created_at);
end;
$$;

-- Removing a profile clears its name and photo and gives it a placeholder username, so they have to pick a new one
-- the next time the app loads their profile. The app deletes the photos first, through admin_report_files.
create or replace function public.admin_resolve(p_type text, p_target uuid, p_user uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_action not in ('dismiss', 'remove') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'remove' then
    case p_type
      when 'post' then delete from public.posts where id = p_target;
      when 'comment' then delete from public.post_comments where id = p_target;
      when 'review' then delete from public.place_reviews where id = p_target;
      when 'list' then delete from public.place_lists where id = p_target;
      when 'reaction' then delete from public.post_reactions where post_id = p_target and user_id = p_user;
      when 'poll' then delete from public.polls where id = p_target;
      when 'plan' then delete from public.plans where id = p_target;
      when 'profile' then
        update public.profiles
        set username = 'eater_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 18),
            display_name = 'New Eater', avatar_url = null
        where id = p_target;
      else raise exception 'unknown report type' using errcode = '22023';
    end case;
  end if;
  update public.content_reports
  set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end, reviewed_at = now()
  where target_type = p_type and target_id = p_target and reported_user_id = p_user and status = 'open';
end;
$$;
