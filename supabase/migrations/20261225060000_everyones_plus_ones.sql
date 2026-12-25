-- Everyone who came to a plan can name who they brought. `plans.plus_ones` stays the planner's own, which app versions
-- from before this read and write; everyone else's are on their row in the plan.
alter table public.plan_members add column plus_ones text[] not null default '{}';
create trigger plan_members_word_filter before insert or update on public.plan_members
  for each row execute function private.reject_blocked_terms('plus_ones');

-- Typed names, tidied and in order. Refuses too many or too long.
create function private.tidy_plus_ones(p_names text[])
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  names text[] := array(
    select t.name
    from (
      select btrim(regexp_replace(x, '\s+', ' ', 'g')) as name, n
      from unnest(coalesce(p_names, '{}')) with ordinality as u (x, n)
    ) t
    where t.name <> ''
    order by t.n
  );
begin
  if cardinality(names) > 10 then
    raise exception 'you can add up to 10 plus ones' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(names) x where char_length(x) > 40) then
    raise exception 'keep each name under 40 letters' using errcode = 'P0001';
  end if;
  return names;
end;
$$;
revoke all on function private.tidy_plus_ones(text[]) from public, anon, authenticated;

-- As before, and anyone marked as not coming loses the plus ones they named.
create or replace function public.end_plan(p_plan uuid, p_attended uuid[], p_plus_ones text[] default '{}')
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
  names := private.tidy_plus_ones(p_plus_ones);

  update public.plans set ended_at = coalesce(ended_at, now()), plus_ones = names where id = p_plan;
  update public.plan_members set
    attended = user_id = any (coalesce(p_attended, '{}')),
    plus_ones = case when user_id = any (coalesce(p_attended, '{}')) then plus_ones else '{}' end
  where plan_id = p_plan;
end;
$$;

-- Names who you brought to a plan you came to, replacing any you named before. The planner uses end_plan.
create function public.set_my_plus_ones(p_plan uuid, p_names text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not public.in_plan(p_plan) then
    raise exception 'you''re not in this plan' using errcode = '42501';
  end if;
  update public.plan_members m set plus_ones = private.tidy_plus_ones(p_names)
  where m.plan_id = p_plan and m.user_id = me and m.attended
    and exists (select 1 from public.plans p where p.id = p_plan and p.ended_at is not null and p.creator_id <> me);
  if not found then
    raise exception 'only people who came can add plus ones' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.set_my_plus_ones(uuid, text[]) from public, anon;
grant execute on function public.set_my_plus_ones(uuid, text[]) to authenticated;
