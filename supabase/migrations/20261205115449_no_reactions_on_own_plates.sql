-- Nobody reacts to their own plate: new or edited self-reactions are rejected and any older ones stay hidden.
create policy reactions_not_on_own_post_insert on public.post_reactions
  as restrictive for insert to authenticated
  with check (not exists (
    select 1 from public.posts p
    where p.id = post_reactions.post_id and p.user_id = post_reactions.user_id
  ));

create policy reactions_not_on_own_post_update on public.post_reactions
  as restrictive for update to authenticated
  using (not exists (
    select 1 from public.posts p
    where p.id = post_reactions.post_id and p.user_id = post_reactions.user_id
  ))
  with check (not exists (
    select 1 from public.posts p
    where p.id = post_reactions.post_id and p.user_id = post_reactions.user_id
  ));

create policy reactions_not_on_own_post_read on public.post_reactions
  as restrictive for select to authenticated
  using (not exists (
    select 1 from public.posts p
    where p.id = post_reactions.post_id and p.user_id = post_reactions.user_id
  ));
