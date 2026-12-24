-- "Where should we eat?" polls, group plans, and an admin moderation queue.
--
-- Polls and plans are private to the people in them. Only the creator's foodies can be added. Creating, inviting and
-- answering go through the functions below or own-row policies; reads go through the tables' member-only policies.

-- ---------------------------------------------------------------------------------------------------------------
-- Polls
create table public.polls (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 80),
  closes_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  unique (poll_id, place_id)
);

create table public.poll_members (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (poll_id, user_id)
);
create index poll_members_user_idx on public.poll_members (user_id);

create table public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index poll_votes_user_idx on public.poll_votes (user_id);

create function public.in_poll(p_poll uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.poll_members m where m.poll_id = p_poll and m.user_id = (select auth.uid()));
$$;
revoke all on function public.in_poll(uuid) from public, anon;
grant execute on function public.in_poll(uuid) to authenticated;

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_members enable row level security;
alter table public.poll_votes enable row level security;

create policy polls_select_member on public.polls for select to authenticated using (public.in_poll(id));
create policy polls_delete_creator on public.polls for delete to authenticated
  using (creator_id = (select auth.uid()));
create policy poll_options_select_member on public.poll_options for select to authenticated
  using (public.in_poll(poll_id));
create policy poll_members_select_member on public.poll_members for select to authenticated
  using (public.in_poll(poll_id));
create policy poll_members_leave on public.poll_members for delete to authenticated
  using (user_id = (select auth.uid()));
create policy poll_votes_select_member on public.poll_votes for select to authenticated
  using (public.in_poll(poll_id));

-- You vote (or change or take back your vote) only in an open poll you're in, for one of its own options.
create policy poll_votes_insert_own on public.poll_votes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.in_poll(poll_id)
    and exists (select 1 from public.polls p where p.id = poll_id and p.closes_at > now())
    and exists (select 1 from public.poll_options o where o.id = option_id and o.poll_id = poll_votes.poll_id)
  );
create policy poll_votes_update_own on public.poll_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.polls p where p.id = poll_id and p.closes_at > now())
    and exists (select 1 from public.poll_options o where o.id = option_id and o.poll_id = poll_votes.poll_id)
  );
create policy poll_votes_delete_own on public.poll_votes for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.polls p where p.id = poll_id and p.closes_at > now())
  );

grant select, delete on public.polls to authenticated;
grant select on public.poll_options to authenticated;
grant select, delete on public.poll_members to authenticated;
grant select, insert, update, delete on public.poll_votes to authenticated;

-- Starts a poll: 2–4 spots, up to 20 of your foodies, open for 1 to 72 hours. Pushes everyone invited.
create function public.create_poll(p_question text, p_places uuid[], p_members uuid[], p_hours integer default 24)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  poll uuid;
  invited uuid[];
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if cardinality(array(select distinct x from unnest(p_places) x)) not between 2 and 4 then
    raise exception 'pick 2 to 4 spots' using errcode = '23514';
  end if;
  invited := array(
    select distinct x from unnest(p_members) x
    where x <> me and public.are_friends(me, x) and not public.is_blocked_with(x)
  );
  if cardinality(invited) = 0 then
    raise exception 'add at least one foodie' using errcode = '23514';
  end if;
  if cardinality(invited) > 20 then
    raise exception 'a poll can have up to 20 foodies' using errcode = '23514';
  end if;
  if (select count(*) from public.polls p where p.creator_id = me and p.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'that''s a lot of polls, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.polls (creator_id, question, closes_at)
  values (me, btrim(coalesce(nullif(btrim(p_question), ''), 'where should we eat?')),
          now() + make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 72)))
  returning id into poll;
  insert into public.poll_options (poll_id, place_id)
    select poll, x from (select distinct x from unnest(p_places) x) s
    where exists (select 1 from public.places pl where pl.id = s.x);
  if (select count(*) from public.poll_options o where o.poll_id = poll) < 2 then
    raise exception 'pick 2 to 4 spots' using errcode = '23514';
  end if;
  insert into public.poll_members (poll_id, user_id)
    select poll, x from unnest(array_append(invited, me)) x;

  perform private.send_push_to(
    invited,
    'plans',
    coalesce(private.display_name(me), 'a foodie') || ' asked: ' || lower(btrim(coalesce(nullif(btrim(p_question), ''), 'where should we eat?'))),
    'tap to vote 🗳️',
    jsonb_build_object('url', '/poll/' || poll)
  );
  return poll;
end;
$$;
revoke all on function public.create_poll(text, uuid[], uuid[], integer) from public, anon;
grant execute on function public.create_poll(text, uuid[], uuid[], integer) to authenticated;

-- Ends a poll now (creator only).
create function public.close_poll(p_poll uuid)
returns void language sql security definer set search_path = '' as $$
  update public.polls set closes_at = least(closes_at, now())
  where id = p_poll and creator_id = (select auth.uid());
$$;
revoke all on function public.close_poll(uuid) from public, anon;
grant execute on function public.close_poll(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Plans
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  place_id uuid references public.places (id) on delete set null,
  starts_at timestamptz not null,
  poll_id uuid references public.polls (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.plan_members (
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'going', 'maybe', 'out')),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create index plan_members_user_idx on public.plan_members (user_id);

create function public.in_plan(p_plan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_members m where m.plan_id = p_plan and m.user_id = (select auth.uid()));
$$;
revoke all on function public.in_plan(uuid) from public, anon;
grant execute on function public.in_plan(uuid) to authenticated;

alter table public.plans enable row level security;
alter table public.plan_members enable row level security;

create policy plans_select_member on public.plans for select to authenticated using (public.in_plan(id));
create policy plans_update_creator on public.plans for update to authenticated
  using (creator_id = (select auth.uid())) with check (creator_id = (select auth.uid()));
create policy plans_delete_creator on public.plans for delete to authenticated
  using (creator_id = (select auth.uid()));
create policy plan_members_select_member on public.plan_members for select to authenticated
  using (public.in_plan(plan_id));
-- Your own answer: going, maybe or out.
create policy plan_members_answer_own on public.plan_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, delete on public.plans to authenticated;
grant update (title, place_id, starts_at) on public.plans to authenticated;
grant select on public.plan_members to authenticated;
grant update (status) on public.plan_members to authenticated;

create function private.plan_member_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger plan_members_touch before update on public.plan_members
  for each row execute function private.plan_member_touch();

-- Makes a plan with up to 20 of your foodies and pushes them. `p_poll` links it to the poll it came from.
create function public.create_plan(
  p_title text, p_place uuid, p_starts_at timestamptz, p_members uuid[], p_poll uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  plan uuid;
  invited uuid[];
  spot text;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_starts_at < now() - interval '1 day' or p_starts_at > now() + interval '180 days' then
    raise exception 'pick a time in the next six months' using errcode = '23514';
  end if;
  invited := array(
    select distinct x from unnest(coalesce(p_members, '{}')) x
    where x <> me and public.are_friends(me, x) and not public.is_blocked_with(x)
  );
  if cardinality(invited) > 20 then
    raise exception 'a plan can have up to 20 foodies' using errcode = '23514';
  end if;
  if (select count(*) from public.plans p where p.creator_id = me and p.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'that''s a lot of plans, try again in a bit' using errcode = 'P0001';
  end if;
  if p_poll is not null and not exists (
    select 1 from public.poll_members m where m.poll_id = p_poll and m.user_id = me
  ) then
    p_poll := null;
  end if;

  insert into public.plans (creator_id, title, place_id, starts_at, poll_id)
  values (me, btrim(p_title), p_place, p_starts_at, p_poll)
  returning id into plan;
  insert into public.plan_members (plan_id, user_id, status) values (plan, me, 'going');
  insert into public.plan_members (plan_id, user_id) select plan, x from unnest(invited) x;

  select pl.name into spot from public.places pl where pl.id = p_place;
  if cardinality(invited) > 0 then
    perform private.send_push_to(
      invited,
      'plans',
      coalesce(private.display_name(me), 'a foodie') || ' made a plan: ' || lower(btrim(p_title)),
      concat_ws(' · ', lower(spot), 'are you in? 🍽️'),
      jsonb_build_object('url', '/plan/' || plan)
    );
  end if;
  return plan;
end;
$$;
revoke all on function public.create_plan(text, uuid, timestamptz, uuid[], uuid) from public, anon;
grant execute on function public.create_plan(text, uuid, timestamptz, uuid[], uuid) to authenticated;

-- Adds more of your foodies to a plan you're in.
create function public.invite_to_plan(p_plan uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  added uuid[];
  title text;
begin
  if not exists (select 1 from public.plan_members m where m.plan_id = p_plan and m.user_id = me) then
    raise exception 'you''re not in this plan' using errcode = '42501';
  end if;
  if (select count(*) from public.plan_members m where m.plan_id = p_plan) + cardinality(p_members) > 21 then
    raise exception 'a plan can have up to 20 foodies' using errcode = '23514';
  end if;
  with ins as (
    insert into public.plan_members (plan_id, user_id)
      select p_plan, x from (select distinct x from unnest(p_members) x) s
      where s.x <> me and public.are_friends(me, s.x) and not public.is_blocked_with(s.x)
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
revoke all on function public.invite_to_plan(uuid, uuid[]) from public, anon;
grant execute on function public.invite_to_plan(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Moderation queue for app admins: open reports grouped by what was reported, with a short preview.
create function public.admin_reports()
returns table (
  target_type text, target_id uuid, reported_user_id uuid, reported_name text, reasons text[], details text[],
  reports integer, first_reported timestamptz, preview text, photo text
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
        else null
      end
    from public.content_reports cr
    where cr.status = 'open'
    group by cr.target_type, cr.target_id, cr.reported_user_id
    order by count(*) desc, min(cr.created_at);
end;
$$;
revoke all on function public.admin_reports() from public, anon;
grant execute on function public.admin_reports() to authenticated;

-- Dismisses a report, or removes what was reported (plate, comment, review, list or reaction) and closes every
-- open report on it. Removed plate photos are left for the storage sweep; the row and its responses go at once.
create function public.admin_resolve(p_type text, p_target uuid, p_user uuid, p_action text)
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
      else raise exception 'profiles can''t be removed here; dismiss, or delete the account in the dashboard'
        using errcode = '22023';
    end case;
  end if;
  update public.content_reports
  set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end, reviewed_at = now()
  where target_type = p_type and target_id = p_target and reported_user_id = p_user and status = 'open';
end;
$$;
revoke all on function public.admin_resolve(text, uuid, uuid, text) from public, anon;
grant execute on function public.admin_resolve(text, uuid, uuid, text) to authenticated;

revoke all on all tables in schema public from anon;
