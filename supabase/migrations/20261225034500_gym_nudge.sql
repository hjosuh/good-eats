-- A sixth nudge: "go gym go go go". Everything else in send_nudge is unchanged.
alter table public.nudges
  drop constraint nudges_kind_check,
  add constraint nudges_kind_check
    check (kind in ('whatcha_eating', 'eat_reminder', 'water', 'pics', 'lets_eat', 'gym'));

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
    when 'gym' then 'go gym go go go 💪'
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

  perform private.send_push_to(
    array[p_recipient],
    'nudges',
    coalesce(private.display_name(me), 'someone') || ' nudged you 👉',
    message,
    jsonb_build_object('url', '/capture', 'nudge', p_kind)
  );
end;
$$;
