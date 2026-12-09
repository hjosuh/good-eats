-- Store-required safety tools: blocking foodies and reporting content.

create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;

create policy user_blocks_select_own on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy user_blocks_delete_own on public.user_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
-- Blocks are created through block_foodie().

-- True when the signed-in user and p_user have blocked each other in either direction.

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'reaction', 'review', 'list', 'profile')),
  target_id uuid not null,
  reported_user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other')),
  details text check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint content_reports_once unique (reporter_id, target_type, target_id, reported_user_id)
);
create index content_reports_open_idx on public.content_reports (created_at) where status = 'open';
create index content_reports_reported_user_idx on public.content_reports (reported_user_id);
alter table public.content_reports enable row level security;

create policy content_reports_select_own_or_admin on public.content_reports
  for select to authenticated using (reporter_id = (select auth.uid()) or public.is_app_admin());
create policy content_reports_update_admin on public.content_reports
  for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());
-- Reports are filed through report_content() so the author is looked up server-side.
