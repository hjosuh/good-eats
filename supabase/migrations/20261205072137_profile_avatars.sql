-- Profile photos live in the public `avatars` bucket at `<user id>/<uuid>.jpg`.
-- profiles.avatar_url stores that object path (the app builds the public URL), so a
-- profile can never point other clients at an arbitrary external URL.
update public.profiles
set avatar_url = null
where avatar_url is not null
  and avatar_url !~ ('^' || id::text || '/[a-f0-9-]{36}[.]jpg$');

alter table public.profiles
  add constraint profiles_avatar_path check (
    avatar_url is null or avatar_url ~ ('^' || id::text || '/[a-f0-9-]{36}[.]jpg$')
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public URLs serve reads; this policy only lets owners see (and therefore delete) their files.
create policy avatars_read_own on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[a-f0-9-]{36}[.]jpg$'
  );
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
