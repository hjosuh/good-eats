-- Nudges: up to 10 per minute per foodie, and pushes that work when Expo requires an access token.
--
-- Expo's push API answers 403 UNAUTHORIZED to every send once "enhanced push security" is on for the
-- project, which silently dropped every nudge and "just ate" push. When a secret named
-- expo_access_token exists in Supabase Vault it is now sent as a bearer token; without it, requests go out
-- unauthenticated exactly as before. Store it once from the SQL editor:
--   select vault.create_secret('<expo access token>', 'expo_access_token');

create or replace function private.send_push(p_user_ids uuid[], p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
  access_token text;
  request_headers jsonb := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json');
begin
  select s.decrypted_secret into access_token
  from vault.decrypted_secrets s
  where s.name = 'expo_access_token'
  limit 1;

  if nullif(access_token, '') is not null then
    request_headers := request_headers || jsonb_build_object('Authorization', 'Bearer ' || access_token);
  end if;

  -- Expo accepts at most 100 messages per request.
  for batch in
    select jsonb_agg(msg)
    from (
      select
        jsonb_build_object(
          'to', t.token,
          'title', p_title,
          'body', p_body,
          'sound', 'default',
          'data', p_data
        ) as msg,
        (row_number() over (order by t.token) - 1) / 100 as grp
      from public.push_tokens t
      where t.user_id = any (p_user_ids)
    ) m
    group by grp
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := request_headers
    );
  end loop;
end;
$$;

revoke all on function private.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;

create or replace function public.send_nudge(p_recipient uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  message text;
begin
  if me is null then
    raise exception 'not signed in';
  end if;

  if not public.are_friends(me, p_recipient) then
    raise exception 'you can only nudge foodies in your circle';
  end if;

  message := case p_kind
    when 'whatcha_eating' then 'what are you eating rn? 👀'
    when 'eat_reminder' then 'don''t forget to eat 🍽️'
    when 'water' then 'drink some water 💧'
    when 'pics' then 'pics or it didn''t happen 📸'
    when 'lets_eat' then 'let''s grab food? 🍜'
  end;
  if message is null then
    raise exception 'unknown nudge';
  end if;

  -- Serialise taps on the same pair so rapid-fire nudges cannot slip past the limit together.
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_recipient::text, 0));

  if (
    select count(*) from public.nudges n
    where n.sender_id = me
      and n.recipient_id = p_recipient
      and n.created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'easy, 10 nudges a minute max';
  end if;

  insert into public.nudges (sender_id, recipient_id, kind) values (me, p_recipient, p_kind);

  perform private.send_push(
    array[p_recipient],
    coalesce(private.display_name(me), 'someone') || ' nudged you 👉',
    message,
    jsonb_build_object('url', '/capture', 'nudge', p_kind)
  );
end;
$$;

revoke all on function public.send_nudge(uuid, text) from public, anon;
grant execute on function public.send_nudge(uuid, text) to authenticated;

-- The reaction rule is mostly enforced by the app, but keep the database message in the app's lower-case voice.
create or replace function public.keep_reaction_selfie()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.photo_path is not null and new.photo_path is null then
    raise exception 'a reaction selfie can be replaced but not removed'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
