-- Reviews can run to 2000 characters, up from 1000. Goes live before the app version that allows it.
alter table public.place_reviews drop constraint if exists place_reviews_body_check;
alter table public.place_reviews add constraint place_reviews_body_check
  check (char_length(btrim(body)) between 1 and 2000);
