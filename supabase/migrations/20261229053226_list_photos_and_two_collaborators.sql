-- A photo for lists you make, and up to two foodies who add spots to a list with you. Collaborators only take off the
-- spots they added themselves; whoever made the list can take off anything.

-- ---------------------------------------------------------------------------------------------------------------
-- The photo lives in the public review-photos bucket, in the owner's own folder, like the photos on their reviews.
alter table public.place_lists add column photo_path text;
alter table public.place_lists add constraint place_lists_photo_own check (
  photo_path is null
  or (kind = 'custom' and photo_path ~ ('^' || owner_id::text || '/[a-f0-9-]{36}[.]jpg$'))
);

create function private.check_list_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.photo_path is not null and (tg_op = 'INSERT' or new.photo_path is distinct from old.photo_path)
     and not exists (
       select 1 from storage.objects o where o.bucket_id = 'review-photos' and o.name = new.photo_path
     ) then
    raise exception 'that photo did not upload, try again' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_list_photo() from public, anon, authenticated;
create trigger place_lists_photo
  before insert or update of photo_path on public.place_lists
  for each row execute function private.check_list_photo();

-- ---------------------------------------------------------------------------------------------------------------
-- Two collaborators at most. Locking the list makes two invites sent at once count each other.
create function private.limit_list_members()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.place_lists l where l.id = new.list_id for update;
  if (select count(*) from public.place_list_members m where m.list_id = new.list_id) >= 2 then
    raise exception 'a list can have up to 2 collaborators' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_list_members() from public, anon, authenticated;
create trigger place_list_members_limit
  before insert on public.place_list_members
  for each row execute function private.limit_list_members();

-- Blocking ends any list the two of you share. Otherwise someone you can no longer see would keep adding spots and
-- hold one of the two places.
create function private.unshare_lists_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.place_list_members m
  using public.place_lists l
  where l.id = m.list_id
    and ((l.owner_id = new.blocker_id and m.user_id = new.blocked_id)
      or (l.owner_id = new.blocked_id and m.user_id = new.blocker_id));
  return null;
end;
$$;
revoke all on function private.unshare_lists_on_block() from public, anon, authenticated;
create trigger user_blocks_unshare_lists
  after insert on public.user_blocks
  for each row execute function private.unshare_lists_on_block();

-- ---------------------------------------------------------------------------------------------------------------
-- Spots: the owner removes anything, a collaborator only what they added.
drop policy place_list_items_delete_editor on public.place_list_items;
create policy place_list_items_delete_owner_or_adder on public.place_list_items for delete to authenticated
  using (
    exists (select 1 from public.place_lists l where l.id = list_id and l.owner_id = (select auth.uid()))
    or (added_by = (select auth.uid()) and public.can_edit_place_list(list_id))
  );

drop policy place_list_items_update_editor on public.place_list_items;
create policy place_list_items_update_owner_or_adder on public.place_list_items for update to authenticated
  using (
    exists (select 1 from public.place_lists l where l.id = list_id and l.owner_id = (select auth.uid()))
    or (added_by = (select auth.uid()) and public.can_edit_place_list(list_id))
  )
  with check (
    exists (select 1 from public.place_lists l where l.id = list_id and l.owner_id = (select auth.uid()))
    or (added_by = (select auth.uid()) and public.can_edit_place_list(list_id))
  );
-- Only the note can change, so no one can rewrite who added a spot.
revoke update on public.place_list_items from authenticated;
grant update (note) on public.place_list_items to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Same as 20261205134737 apart from: a list's own photo is its cover, photo_path, and can_remove, which says whether
-- you may take p_place off the list. New columns mean the function has to be dropped first.
drop function public.browse_lists(text, uuid, uuid);
create function public.browse_lists(p_scope text, p_place uuid default null, p_owner uuid default null)
returns table (
  id uuid,
  owner_id uuid,
  kind text,
  title text,
  description text,
  emoji text,
  visibility text,
  featured boolean,
  featured_rank integer,
  updated_at timestamptz,
  item_count integer,
  cover_photo text,
  has_place boolean,
  is_member boolean,
  owner jsonb,
  photo_path text,
  can_remove boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.owner_id, l.kind, l.title, l.description, l.emoji, l.visibility, l.featured, l.featured_rank,
    l.updated_at,
    (select count(*)::integer from public.place_list_items i where i.list_id = l.id),
    coalesce(l.photo_path, (
      select rv.photos[1]
      from public.place_list_items i
      join public.place_reviews rv on rv.place_id = i.place_id
      where i.list_id = l.id
      order by i.created_at desc, rv.created_at desc
      limit 1
    )),
    p_place is not null and exists (
      select 1 from public.place_list_items i where i.list_id = l.id and i.place_id = p_place
    ),
    exists (
      select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid())
    ),
    jsonb_build_object('id', pr.id, 'username', pr.username, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url),
    l.photo_path,
    p_place is not null and exists (
      select 1 from public.place_list_items i
      where i.list_id = l.id and i.place_id = p_place
        and (l.owner_id = (select auth.uid()) or i.added_by = (select auth.uid()))
    )
  from public.place_lists l
  join public.profiles pr on pr.id = l.owner_id
  where case p_scope
    when 'mine' then
      l.owner_id = (select auth.uid())
      or exists (select 1 from public.place_list_members m where m.list_id = l.id and m.user_id = (select auth.uid()))
    when 'featured' then l.featured
    when 'foodies' then
      l.kind = 'custom'
      and l.owner_id <> (select auth.uid())
      and l.visibility <> 'private'
      and public.are_friends((select auth.uid()), l.owner_id)
    when 'user' then l.owner_id = p_owner
    else false
  end
  order by
    case when p_scope = 'mine' and l.kind = 'want' then 0 else 1 end,
    case when p_scope = 'featured' then l.featured_rank end nulls last,
    l.updated_at desc
  limit 100;
$$;
revoke all on function public.browse_lists(text, uuid, uuid) from public, anon;
grant execute on function public.browse_lists(text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- A reported list shows its photo to the admins, and removing the list removes the photo.
create or replace function private.report_files(p_type text, p_target uuid, p_user uuid)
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
  select 'review-photos', l.photo_path from public.place_lists l
  where p_type = 'list' and l.id = p_target and l.photo_path is not null
  union all
  select 'avatars', pr.avatar_url from public.profiles pr
  where p_type = 'profile' and pr.id = p_target and pr.avatar_url is not null
  union all
  select 'avatars', regexp_replace(pr.avatar_url, '-pop[.]jpg$', '-pop.webp') from public.profiles pr
  where p_type = 'profile' and pr.id = p_target and pr.avatar_url like '%-pop.jpg'
  union all
  select 'avatars', o.name from storage.objects o
  where p_type = 'profile' and o.bucket_id = 'avatars' and split_part(o.name, '/', 1) = p_target::text
    and o.name like '%-src.jpg';
$$;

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
        when 'list' then (select l.photo_path from public.place_lists l where l.id = cr.target_id)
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
