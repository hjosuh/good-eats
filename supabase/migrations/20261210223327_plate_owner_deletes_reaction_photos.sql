-- Deleting a plate also cleans up the selfie reactions foodies left on it. Reaction photos live at
-- <reactor id>/<post id>/<uuid>.jpg, so the plate's owner may delete any object filed under their post.
-- The client removes them before deleting the post row, while the post (and this check) still exists.
create policy reaction_photos_delete_by_post_owner
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'post-reactions'
  and exists (
    select 1
    from public.posts p
    where p.id::text = (storage.foldername(name))[2]
      and p.user_id = (select auth.uid())
  )
);
