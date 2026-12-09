-- Places come from a map picker (name, address, coordinates); songs from an Apple Music search (artist, artwork).
alter table public.posts
  add column location_lat double precision,
  add column location_lng double precision,
  add column location_address text,
  add column apple_music_artist text,
  add column apple_music_artwork_url text;

-- Coordinates come as a pair, always alongside a place name, and stay on the globe.
alter table public.posts
  add constraint posts_location_point check (
    (location_lat is null and location_lng is null)
    or (
      location_name is not null
      and location_lat is not null and location_lat between -90 and 90
      and location_lng is not null and location_lng between -180 and 180
    )
  ),
  add constraint posts_location_address check (
    location_address is null
    or (location_name is not null and char_length(btrim(location_address)) between 1 and 200)
  ),
  add constraint posts_music_artist check (
    apple_music_artist is null
    or (apple_music_url is not null and char_length(btrim(apple_music_artist)) between 1 and 160)
  ),
  -- Artwork is rendered on other people's phones, so it may only point at Apple's image CDN.
  add constraint posts_music_artwork check (
    apple_music_artwork_url is null
    or (
      apple_music_url is not null
      and char_length(apple_music_artwork_url) <= 512
      and apple_music_artwork_url ~ '^https://([a-z0-9-]+[.])*mzstatic[.]com/[^[:space:]]+$'
    )
  );
