-- Pop-out profile photos: the person cut out, with their head rising past the circle.
-- `<user id>/<uuid>-pop.jpg` is a plain square version, which small avatars and older app versions show, and
-- `<uuid>-pop.webp` beside it is the transparent pop-out. profiles.avatar_url always names the .jpg, so the name alone
-- says there's a pop-out and nothing else that reads avatar_url has to change.
-- `<another uuid>-src.jpg` is the uncut photo, kept so its owner can switch back to a regular one. Its random name
-- isn't stored anywhere others can read, and only the owner can list the folder.
alter table public.profiles drop constraint if exists profiles_avatar_path;
alter table public.profiles
  add constraint profiles_avatar_path check (
    avatar_url is null or avatar_url ~ ('^' || id::text || '/[a-f0-9-]{36}(-pop)?[.]jpg$')
  );

update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/webp'] where id = 'avatars';

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[a-f0-9-]{36}((-pop|-src)?[.]jpg|-pop[.]webp)$'
  );

-- Removing a reported profile photo removes its pop-out and the uncut photo too.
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
