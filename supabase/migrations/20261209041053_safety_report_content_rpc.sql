create or replace function public.report_content(
  p_type text,
  p_target uuid,
  p_reason text,
  p_details text default null,
  p_user uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  author uuid;
  clean_details text := nullif(left(btrim(coalesce(p_details, '')), 500), '');
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other') then
    raise exception 'pick a reason' using errcode = '22023';
  end if;

  author := case p_type
    when 'post' then (select p.user_id from public.posts p where p.id = p_target)
    when 'comment' then (select c.user_id from public.post_comments c where c.id = p_target)
    when 'reaction' then (select r.user_id from public.post_reactions r where r.post_id = p_target and r.user_id = p_user)
    when 'review' then (select v.user_id from public.place_reviews v where v.id = p_target)
    when 'list' then (select l.owner_id from public.place_lists l where l.id = p_target)
    when 'profile' then (select pr.id from public.profiles pr where pr.id = p_target)
  end;
  if author is null then
    raise exception 'that isn''t here anymore' using errcode = 'P0002';
  end if;
  if author = me then
    raise exception 'you can''t report your own stuff' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_content:' || me::text, 0));
  if (
    select count(*) from public.content_reports cr
    where cr.reporter_id = me and cr.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'you''ve sent a lot of reports, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.content_reports (reporter_id, target_type, target_id, reported_user_id, reason, details)
  values (me, p_type, p_target, author, p_reason, clean_details)
  on conflict (reporter_id, target_type, target_id, reported_user_id) do update
    set reason = excluded.reason, details = excluded.details, status = 'open', created_at = now(), reviewed_at = null;

  begin
    perform private.send_push(
      array(select a.user_id from public.app_admins a),
      'good eats: new report',
      p_type || ' reported for ' || replace(p_reason, '_', ' '),
      jsonb_build_object('report', true)
    );
  exception when others then
    raise warning 'report_content push failed: %', sqlerrm;
  end;
end;
$$;

revoke execute on function public.report_content(text, uuid, text, text, uuid) from public, anon;
grant execute on function public.report_content(text, uuid, text, text, uuid) to authenticated;
