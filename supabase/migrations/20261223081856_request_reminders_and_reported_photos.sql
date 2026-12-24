-- Playful foodie request pushes, one reminder for requests nobody has answered, and admins can see the photos of what was reported.

-- ---------------------------------------------------------------------------------------------------------------
-- Foodie requests: a push title picked at random. The body always says what the tap is for. Same as 20261215010100
-- apart from the wording.
create or replace function private.notify_foodie_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  titles text[] := array[
    '%s thinks you''re a real foodie 👀',
    '%s wants a seat at your table 🍽️',
    '%s heard you have good taste 😋',
    '%s wants to see what you''re eating 🍜',
    '%s is hungry for your plates 🤤',
    '%s wants to swap bites with you 🍕'
  ];
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.send_push_to(
      array[new.addressee_id],
      'circle',
      format(
        titles[1 + floor(random() * array_length(titles, 1))::int],
        coalesce(private.display_name(new.requester_id), 'someone')
      ),
      'new foodie request. tap to accept or decline',
      jsonb_build_object('url', '/manage')
    );
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform private.send_push_to(
      array[new.requester_id],
      'circle',
      coalesce(private.display_name(new.addressee_id), 'someone') || ' accepted your foodie request 🎉',
      'you''ll see each other''s plates now',
      jsonb_build_object('url', '/foodie/' || new.addressee_id)
    );
  end if;
  return null;
exception when others then
  raise warning 'notify_foodie_request failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.notify_foodie_request() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Request reminders: once a request has waited a day, the person it was sent to gets a single push about it (several
-- waiting requests share one). Only people with a phone to push to are marked as reminded.
create table if not exists private.request_reminders (
  friendship_id uuid primary key references public.friendships (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create or replace function private.send_request_reminders()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select f.addressee_id, array_agg(f.id) as ids, count(*) as waiting,
      (array_agg(private.display_name(f.requester_id) order by f.created_at desc))[1] as newest
    from public.friendships f
    where f.status = 'pending'
      and f.created_at between now() - interval '30 days' and now() - interval '1 day'
      and not exists (select 1 from private.request_reminders d where d.friendship_id = f.id)
      and exists (select 1 from public.push_tokens t where t.user_id = f.addressee_id)
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = f.addressee_id and b.blocked_id = f.requester_id)
           or (b.blocker_id = f.requester_id and b.blocked_id = f.addressee_id)
      )
    group by f.addressee_id
  loop
    insert into private.request_reminders (friendship_id) select unnest(r.ids) on conflict do nothing;
    perform private.send_push_to(
      array[r.addressee_id],
      'circle',
      case when r.waiting = 1
        then coalesce(r.newest, 'someone') || ' is waiting on you 🤝'
        else coalesce(r.newest, 'someone') || ' and ' || (r.waiting - 1) || ' more are waiting on you 🤝'
      end,
      'accept to see each other''s plates',
      jsonb_build_object('url', '/manage')
    );
  end loop;
end;
$$;
revoke all on function private.send_request_reminders() from public, anon, authenticated;

-- Scheduled with pg_cron where it exists (Supabase); local test databases skip this. 22:00 UTC is late afternoon in
-- the eastern US.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $c$select cron.schedule('request-reminders', '0 22 * * *', 'select private.send_request_reminders()')$c$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Reported photos: an app admin can open a plate's photos, or a reaction's selfie, while there is an open report on
-- it. Once the report is closed the photo is private again.
create or replace function public.can_moderate_photo(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_app_admin() and case p_bucket
    when 'food-posts' then exists (
      select 1 from public.posts p
      join public.content_reports cr on cr.target_type = 'post' and cr.target_id = p.id and cr.status = 'open'
      where p_name in (p.food_path, p.selfie_path)
    )
    when 'post-reactions' then exists (
      select 1 from public.post_reactions r
      join public.content_reports cr on cr.target_type = 'reaction' and cr.target_id = r.post_id
        and cr.reported_user_id = r.user_id and cr.status = 'open'
      where r.photo_path = p_name
    )
    else false
  end;
$$;
revoke all on function public.can_moderate_photo(text, text) from public, anon;
grant execute on function public.can_moderate_photo(text, text) to authenticated;

drop policy if exists reported_photos_select_admin on storage.objects;
create policy reported_photos_select_admin on storage.objects for select to authenticated
  using (bucket_id in ('food-posts', 'post-reactions') and public.can_moderate_photo(bucket_id, name));

-- The queue also returns a reported plate's selfie, since that can be what was reported.
drop function public.admin_reports();
create function public.admin_reports()
returns table (
  target_type text, target_id uuid, reported_user_id uuid, reported_name text, reasons text[], details text[],
  reports integer, first_reported timestamptz, preview text, photo text, selfie text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select cr.target_type, cr.target_id, cr.reported_user_id,
      coalesce(private.display_name(cr.reported_user_id), 'someone'),
      array_agg(distinct cr.reason), array_remove(array_agg(cr.details), null),
      count(*)::integer, min(cr.created_at),
      case cr.target_type
        when 'post' then (select coalesce(p.caption, '(no caption)') from public.posts p where p.id = cr.target_id)
        when 'comment' then (select c.body from public.post_comments c where c.id = cr.target_id)
        when 'review' then (select rv.body from public.place_reviews rv where rv.id = cr.target_id)
        when 'list' then (select l.title from public.place_lists l where l.id = cr.target_id)
        when 'reaction' then (
          select r.emoji || case when r.photo_path is not null then ' (selfie)' else '' end from public.post_reactions r
          where r.post_id = cr.target_id and r.user_id = cr.reported_user_id
        )
        else (select '@' || pr.username from public.profiles pr where pr.id = cr.reported_user_id)
      end,
      case cr.target_type
        when 'post' then (select p.food_path from public.posts p where p.id = cr.target_id)
        when 'reaction' then (
          select r.photo_path from public.post_reactions r
          where r.post_id = cr.target_id and r.user_id = cr.reported_user_id
        )
        else null
      end,
      case when cr.target_type = 'post' then (select p.selfie_path from public.posts p where p.id = cr.target_id) end
    from public.content_reports cr
    where cr.status = 'open'
    group by cr.target_type, cr.target_id, cr.reported_user_id
    order by count(*) desc, min(cr.created_at);
end;
$$;
revoke all on function public.admin_reports() from public, anon;
grant execute on function public.admin_reports() to authenticated;
