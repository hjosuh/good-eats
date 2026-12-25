-- Whoever made a plan can end it once it has started, mark who came, and type in plus ones who aren't on the app.
-- Ended plans feed the yearly wrapped.
alter table public.plans
  add column ended_at timestamptz,
  add column plus_ones text[] not null default '{}';
-- Null until the plan ends.
alter table public.plan_members add column attended boolean;

-- Supabase grants every new table in full, so the column-by-column grants these two were made with never narrowed
-- anything. Without this, anyone could mark themselves as having come.
revoke insert, update, truncate, references, trigger on public.plans, public.plan_members from authenticated;
grant update (title, place_id, starts_at) on public.plans to authenticated;
grant update (status) on public.plan_members to authenticated;

-- Plus ones go through the word filter like the title does.
drop trigger plans_word_filter on public.plans;
create trigger plans_word_filter before insert or update on public.plans
  for each row execute function private.reject_blocked_terms('title', 'plus_ones');

-- Ends a plan you made, or changes who came to one you already ended. Everyone in it who isn't in `p_attended` is
-- marked as not coming.
create function public.end_plan(p_plan uuid, p_attended uuid[], p_plus_ones text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  starts timestamptz;
  names text[];
begin
  select p.starts_at into starts from public.plans p where p.id = p_plan and p.creator_id = me for update;
  if not found then
    raise exception 'only whoever made the plan can end it' using errcode = '42501';
  end if;
  if starts > now() then
    raise exception 'this plan hasn''t started yet' using errcode = 'P0001';
  end if;
  names := array(
    select t.name
    from (
      select btrim(regexp_replace(x, '\s+', ' ', 'g')) as name, n
      from unnest(coalesce(p_plus_ones, '{}')) with ordinality as u (x, n)
    ) t
    where t.name <> ''
    order by t.n
  );
  if cardinality(names) > 10 then
    raise exception 'a plan can have up to 10 plus ones' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(names) x where char_length(x) > 40) then
    raise exception 'keep each name under 40 letters' using errcode = 'P0001';
  end if;

  update public.plans set ended_at = coalesce(ended_at, now()), plus_ones = names where id = p_plan;
  update public.plan_members set attended = user_id = any (coalesce(p_attended, '{}')) where plan_id = p_plan;
end;
$$;
revoke all on function public.end_plan(uuid, uuid[], text[]) from public, anon;
grant execute on function public.end_plan(uuid, uuid[], text[]) to authenticated;

-- Answers and invites stop once a plan has ended.
drop policy plan_members_answer_own on public.plan_members;
create policy plan_members_answer_own on public.plan_members for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.plans p where p.id = plan_id and p.ended_at is null)
  )
  with check (user_id = (select auth.uid()));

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
  if exists (select 1 from public.plans p where p.id = p_plan and p.ended_at is not null) then
    raise exception 'this plan is over' using errcode = 'P0001';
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
