alter table public.posts
  add column location_name text,
  add column apple_music_url text,
  add column apple_music_title text,
  add constraint posts_location_length check (
    location_name is null or char_length(btrim(location_name)) between 1 and 120
  ),
  add constraint posts_music_url check (
    apple_music_url is null or (
      char_length(apple_music_url) <= 2048
      and apple_music_url ~ '^https://music[.]apple[.]com/[a-z]{2}/(album/([^/?#]+/)?[0-9]+[?]i=[0-9]+|song/([^/?#]+/)?[0-9]+)$'
    )
  ),
  add constraint posts_music_title check (
    apple_music_title is null or (
      apple_music_url is not null and char_length(btrim(apple_music_title)) between 1 and 160
    )
  );

create index posts_memories_idx on public.posts (user_id, eaten_on desc, created_at desc, id desc);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at desc, id desc);
create index post_comments_user_idx on public.post_comments (user_id);

create table public.post_reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in (
    U&'\+01F60D', U&'\+01F60B', U&'\+01F924', U&'\+01F525', U&'\+01F602', U&'\+01F44F'
  )),
  photo_path text,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id),
  constraint reaction_photo_owner check (
    photo_path is null or
    photo_path ~ ('^' || user_id::text || '/' || post_id::text || '/[a-f0-9-]{36}[.]jpg$')
  )
);
create index post_reactions_user_idx on public.post_reactions (user_id);

alter table public.post_comments enable row level security;
alter table public.post_reactions enable row level security;
grant select, insert, delete on public.post_comments to authenticated;
grant select, insert, update, delete on public.post_reactions to authenticated;

-- Reading the parent through its RLS preserves the existing friends/post-to-unlock rules.
create policy comments_read_visible_post on public.post_comments
  for select to authenticated using (
    exists (select 1 from public.posts p where p.id = post_id)
  );
create policy comments_insert_own on public.post_comments
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id)
  );
create policy comments_delete_own on public.post_comments
  for delete to authenticated using (user_id = (select auth.uid()));

create policy reactions_read_visible_post on public.post_reactions
  for select to authenticated using (
    exists (select 1 from public.posts p where p.id = post_id)
  );
create policy reactions_insert_own on public.post_reactions
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id)
  );
create policy reactions_update_own on public.post_reactions
  for update to authenticated using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id)
  );
create policy reactions_delete_own on public.post_reactions
  for delete to authenticated using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-reactions', 'post-reactions', false, 5242880, array['image/jpeg']);

create policy reaction_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'post-reactions'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.post_reactions r where r.photo_path = name)
    )
  );
create policy reaction_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-reactions'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.posts p where p.id::text = (storage.foldername(name))[2]
    )
  );
create policy reaction_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'post-reactions'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
