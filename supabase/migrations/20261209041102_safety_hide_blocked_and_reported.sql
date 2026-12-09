-- Hide blocked foodies (both ways) and anything you have reported.

create policy posts_hide_blocked_reported on public.posts
  as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not public.is_blocked_with(user_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = (select auth.uid()) and cr.target_type = 'post' and cr.target_id = posts.id
      )
    )
  );

create policy comments_hide_blocked_reported on public.post_comments
  as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not public.is_blocked_with(user_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = (select auth.uid()) and cr.target_type = 'comment' and cr.target_id = post_comments.id
      )
    )
  );

create policy reactions_hide_blocked_reported on public.post_reactions
  as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not public.is_blocked_with(user_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = (select auth.uid())
          and cr.target_type = 'reaction'
          and cr.target_id = post_reactions.post_id
          and cr.reported_user_id = post_reactions.user_id
      )
    )
  );

create policy reviews_hide_blocked_reported on public.place_reviews
  as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not public.is_blocked_with(user_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = (select auth.uid()) and cr.target_type = 'review' and cr.target_id = place_reviews.id
      )
    )
  );

create policy place_lists_hide_blocked_reported on public.place_lists
  as restrictive for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      not public.is_blocked_with(owner_id)
      and not exists (
        select 1 from public.content_reports cr
        where cr.reporter_id = (select auth.uid()) and cr.target_type = 'list' and cr.target_id = place_lists.id
      )
    )
  );

-- Someone who blocked you disappears from search and profiles.
create policy profiles_hide_blockers on public.profiles
  as restrictive for select to authenticated
  using (not public.has_blocked_me(id));

-- No new foodie requests between blocked foodies.
create policy friendships_insert_not_blocked on public.friendships
  as restrictive for insert to authenticated
  with check (not public.is_blocked_with(addressee_id));
