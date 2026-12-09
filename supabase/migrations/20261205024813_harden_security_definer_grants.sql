-- Lock down SECURITY DEFINER helpers
revoke execute on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

revoke execute on function public.has_posted_today(date) from public, anon;
grant execute on function public.has_posted_today(date) to authenticated;

revoke execute on function public.ensure_daily_window(date) from public, anon;
grant execute on function public.ensure_daily_window(date) to authenticated;

-- Trigger-only function should not be callable via RPC
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Project leftover if present
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
