-- Recs, part 2: food lists ("want to try" plus your own), lists shared with foodies, featured lists picked by the
-- good eats team, and recs sent to a foodie.
--
-- The list-visibility helpers live in public (security definer) because the authenticated role has no usage on the
-- private schema, and RLS policies run as the caller.

create table public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
-- No policies: only security-definer functions read it.

create function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()));
$$;

revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create table public.place_lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null default 'custom' check (kind in ('want', 'custom')),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  description text check (description is null or char_length(btrim(description)) between 1 and 280),
  emoji text check (emoji is null or char_length(emoji) between 1 and 16),
  visibility text not null default 'foodies' check (visibility in ('private', 'foodies', 'public')),
  featured boolean not null default false,
  featured_rank integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not featured or (visibility = 'public' and kind = 'custom'))
);

create unique index place_lists_one_want_per_owner on public.place_lists (owner_id) where kind = 'want';
create index place_lists_owner_idx on public.place_lists (owner_id, updated_at desc);
create index place_lists_featured_idx on public.place_lists (featured_rank nulls last, updated_at desc) where featured;

alter table public.place_lists enable row level security;

create table public.place_list_items (
  list_id uuid not null references public.place_lists (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  added_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note text check (note is null or char_length(btrim(note)) between 1 and 140),
  created_at timestamptz not null default now(),
  primary key (list_id, place_id)
);

create index place_list_items_place_idx on public.place_list_items (place_id);
create index place_list_items_added_by_idx on public.place_list_items (added_by);
create index place_list_items_list_created_idx on public.place_list_items (list_id, created_at desc);

alter table public.place_list_items enable row level security;

-- Foodies a list owner has invited to add spots with them.
create table public.place_list_members (
  list_id uuid not null references public.place_lists (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);

create index place_list_members_user_idx on public.place_list_members (user_id);

alter table public.place_list_members enable row level security;

create function public.can_view_place_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.place_lists l
    where l.id = p_list
      and (
        l.owner_id = (select auth.uid())
        or l.visibility = 'public'
        or (l.visibility = 'foodies' and public.are_friends((select auth.uid()), l.owner_id))
        or exists (
          select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid())
        )
      )
  );
$$;

create function public.can_edit_place_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.place_lists l
    where l.id = p_list
      and (
        l.owner_id = (select auth.uid())
        or exists (
          select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid())
        )
      )
  );
$$;

revoke all on function public.can_view_place_list(uuid) from public, anon;
revoke all on function public.can_edit_place_list(uuid) from public, anon;
grant execute on function public.can_view_place_list(uuid) to authenticated;
grant execute on function public.can_edit_place_list(uuid) to authenticated;

create policy place_lists_select_visible on public.place_lists for select to authenticated
  using (
    owner_id = (select auth.uid())
    or visibility = 'public'
    or (visibility = 'foodies' and public.are_friends((select auth.uid()), owner_id))
    or public.can_view_place_list(id)
  );
create policy place_lists_insert_own on public.place_lists for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy place_lists_update_own on public.place_lists for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy place_lists_delete_own_custom on public.place_lists for delete to authenticated
  using (owner_id = (select auth.uid()) and kind = 'custom');

create policy place_list_items_select_visible on public.place_list_items for select to authenticated
  using (public.can_view_place_list(list_id));
create policy place_list_items_insert_editor on public.place_list_items for insert to authenticated
  with check (added_by = (select auth.uid()) and public.can_edit_place_list(list_id));
create policy place_list_items_update_editor on public.place_list_items for update to authenticated
  using (public.can_edit_place_list(list_id))
  with check (public.can_edit_place_list(list_id));
create policy place_list_items_delete_editor on public.place_list_items for delete to authenticated
  using (public.can_edit_place_list(list_id));

create policy place_list_members_select_visible on public.place_list_members for select to authenticated
  using (public.can_view_place_list(list_id));
create policy place_list_members_insert_owner on public.place_list_members for insert to authenticated
  with check (
    exists (
      select 1 from public.place_lists l
      where l.id = list_id and l.owner_id = (select auth.uid()) and l.kind = 'custom'
    )
    and user_id <> (select auth.uid())
    and public.are_friends((select auth.uid()), user_id)
  );
create policy place_list_members_delete_owner_or_self on public.place_list_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.place_lists l where l.id = list_id and l.owner_id = (select auth.uid()))
  );

-- Owners can't change a list's kind or owner, only admins pick featured lists, and going non-public drops the feature.
create function private.guard_place_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  admin boolean := me is null or exists (select 1 from public.app_admins a where a.user_id = me);
begin
  new.title := btrim(new.title);
  new.description := nullif(btrim(new.description), '');

  if tg_op = 'INSERT' then
    if (new.featured or new.featured_rank is not null) and not admin then
      raise exception 'only the good eats team can feature lists' using errcode = '42501';
    end if;
    if (select count(*) from public.place_lists l where l.owner_id = new.owner_id) >= 100 then
      raise exception 'you have 100 lists already, clear one out first' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.kind is distinct from old.kind or new.owner_id is distinct from old.owner_id then
    raise exception 'a list can''t change owner or kind' using errcode = '23514';
  end if;
  if (new.featured is distinct from old.featured or new.featured_rank is distinct from old.featured_rank)
    and not admin then
    raise exception 'only the good eats team can feature lists' using errcode = '42501';
  end if;
  if new.featured and new.visibility <> 'public' then
    new.featured := false;
    new.featured_rank := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.guard_place_list() from public, anon, authenticated;

create trigger place_lists_guard
  before insert or update on public.place_lists
  for each row execute function private.guard_place_list();

create function private.touch_place_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if tg_op = 'DELETE' then
    target := old.list_id;
  else
    target := new.list_id;
    if tg_op = 'INSERT' and (select count(*) from public.place_list_items i where i.list_id = target) >= 500 then
      raise exception 'a list holds up to 500 spots' using errcode = 'P0001';
    end if;
    new.note := nullif(btrim(new.note), '');
  end if;
  update public.place_lists l set updated_at = now() where l.id = target;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.touch_place_list() from public, anon, authenticated;

create trigger place_list_items_touch
  before insert or update or delete on public.place_list_items
  for each row execute function private.touch_place_list();

create function private.notify_list_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  list public.place_lists%rowtype;
begin
  select * into list from public.place_lists l where l.id = new.list_id;
  perform private.send_push(
    array[new.user_id],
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

create trigger place_list_members_notify
  after insert on public.place_list_members
  for each row execute function private.notify_list_member();

-- A spot a foodie thinks you should try. Created only through public.send_place_rec (part 3).
create table public.place_recs (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  note text check (note is null or char_length(btrim(note)) between 1 and 140),
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index place_recs_recipient_idx on public.place_recs (recipient_id, created_at desc);
create index place_recs_sender_idx on public.place_recs (sender_id, created_at desc);
create index place_recs_place_idx on public.place_recs (place_id);

alter table public.place_recs enable row level security;

create policy place_recs_select_party on public.place_recs for select to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));
create policy place_recs_delete_recipient on public.place_recs for delete to authenticated
  using ((select auth.uid()) = recipient_id);
