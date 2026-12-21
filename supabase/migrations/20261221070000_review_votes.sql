-- Thumbs up / thumbs down on other people's reviews, with public counts.
--
-- One vote per person per review (+1 or -1); changing your mind updates the row, taking the vote back deletes it.
-- Who voted which way stays private: the table only lets you read your own rows, and everyone else sees totals
-- through review_votes_for(). You can't vote on your own review, or on a review hidden from you (blocked either
-- way, or one you reported), because the insert/update checks read place_reviews under your own RLS.

create table public.review_votes (
  review_id uuid not null references public.place_reviews (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

-- Account deletion cascades by user_id.
create index review_votes_user_idx on public.review_votes (user_id);

alter table public.review_votes enable row level security;

create policy review_votes_select_own on public.review_votes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy review_votes_insert_own on public.review_votes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.place_reviews rv
      where rv.id = review_id and rv.user_id <> (select auth.uid())
    )
  );

create policy review_votes_update_own on public.review_votes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.place_reviews rv
      where rv.id = review_id and rv.user_id <> (select auth.uid())
    )
  );

create policy review_votes_delete_own on public.review_votes for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.review_votes to authenticated;

-- A vote's review and voter never change; only the vote itself does.
create or replace function private.review_votes_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.review_id is distinct from old.review_id or new.user_id is distinct from old.user_id then
    raise exception 'a vote can only change its direction';
  end if;
  new.updated_at := now();
  new.created_at := old.created_at;
  return new;
end;
$$;

create trigger review_votes_touch
  before update on public.review_votes
  for each row execute function private.review_votes_touch();

-- Totals and your own vote for up to 100 reviews at once, skipping any review hidden from you.
create or replace function public.review_votes_for(p_reviews uuid[])
returns table (review_id uuid, ups integer, downs integer, mine smallint)
language sql stable security definer set search_path = '' as $$
  select rv.id,
    count(*) filter (where v.vote = 1)::integer,
    count(*) filter (where v.vote = -1)::integer,
    max(v.vote) filter (where v.user_id = (select auth.uid()))
  from public.place_reviews rv
  left join public.review_votes v on v.review_id = rv.id
  where rv.id = any (p_reviews[1:100])
    and (
      rv.user_id = (select auth.uid())
      or (
        not public.is_blocked_with(rv.user_id)
        and not exists (
          select 1 from public.content_reports cr
          where cr.reporter_id = (select auth.uid()) and cr.target_type = 'review' and cr.target_id = rv.id
        )
      )
    )
  group by rv.id;
$$;

revoke execute on function public.review_votes_for(uuid[]) from public, anon;
grant execute on function public.review_votes_for(uuid[]) to authenticated;
