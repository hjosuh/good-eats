create or replace function public.ensure_daily_window(p_date date default (timezone('utc', now()))::date)
returns public.daily_windows
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.daily_windows;
  seed int;
  hour_offset int;
  minute_offset int;
  opens timestamptz;
  closes timestamptz;
  now_utc timestamptz := timezone('utc', now());
begin
  select * into existing from public.daily_windows where window_date = p_date;
  if found then
    return existing;
  end if;

  seed := abs(hashtext(p_date::text));
  hour_offset := 11 + (seed % 10);
  minute_offset := (seed / 10) % 60;
  opens := (p_date::timestamptz + make_interval(hours => hour_offset, mins => minute_offset));
  closes := opens + interval '15 minutes';

  -- If the scheduled window already closed (or would open far later same day),
  -- open a live 15-minute window starting now so first openers can demo the flow.
  if closes <= now_utc or opens > now_utc + interval '2 hours' then
    opens := now_utc;
    closes := now_utc + interval '15 minutes';
  end if;

  insert into public.daily_windows (window_date, opens_at, closes_at)
  values (p_date, opens, closes)
  on conflict (window_date) do update set window_date = excluded.window_date
  returning * into existing;

  return existing;
end;
$$;

revoke all on function public.ensure_daily_window(date) from public;
revoke execute on function public.ensure_daily_window(date) from anon;
grant execute on function public.ensure_daily_window(date) to authenticated;
