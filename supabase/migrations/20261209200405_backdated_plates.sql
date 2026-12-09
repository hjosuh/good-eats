-- Back-dated plates: logging a meal you missed, on an earlier day or as an earlier meal today.
--
-- eaten_on stays the day a plate belongs to in the calendar, and local_hour the meal it counts as.
-- backdated marks plates added after the fact, so the circle isn't told "just ate" about old food and
-- the viewer doesn't show a clock time that contradicts the meal.
alter table public.posts
  add column backdated boolean not null default false;

-- eaten_on comes from the phone's calendar, so it can be a day ahead of UTC east of Greenwich, never more.
alter table public.posts
  add constraint posts_eaten_on_range
  check (eaten_on >= date '2020-01-01' and eaten_on <= (timezone('utc', now()))::date + 1);
