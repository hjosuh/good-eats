-- Spots can now come from Apple Maps as well as OpenStreetMap. A ref is "N123"/"W45"/"R6" for OpenStreetMap,
-- or "apple:<Apple Maps place id>". The same spot picked from the other map (same name, a few doors away)
-- resolves to the place that already exists, so its ratings stay in one place.

alter table public.places drop constraint places_source_check;
alter table public.places drop constraint places_source_id_check;
alter table public.places
  add constraint places_source_check check (source in ('osm', 'apple')),
  add constraint places_source_id_check check (
    case source
      when 'osm' then source_id ~ '^[NWR][0-9]{1,20}$'
      else source_id ~ '^[A-Za-z0-9._:-]{1,128}$'
    end
  );

create or replace function public.upsert_place(
  p_source_id text,
  p_name text,
  p_lat double precision,
  p_lng double precision,
  p_address text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  apple boolean := coalesce(p_source_id, '') like 'apple:%';
  v_source text := case when apple then 'apple' else 'osm' end;
  v_id text := case when apple then substr(p_source_id, 7) else coalesce(p_source_id, '') end;
  v_name text := left(btrim(coalesce(p_name, '')), 120);
  -- About 150 m either way.
  near_lat double precision := 0.0014;
  near_lng double precision := 0.0014 / greatest(cos(radians(coalesce(p_lat, 0))), 0.05);
  found_id uuid;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (apple and v_id !~ '^[A-Za-z0-9._:-]{1,128}$') or (not apple and v_id !~ '^[NWR][0-9]{1,20}$') then
    raise exception 'only named spots can be rated' using errcode = '22023';
  end if;

  select p.id into found_id from public.places p where p.source = v_source and p.source_id = v_id;
  if found_id is not null then
    return found_id;
  end if;

  -- The same spot from the other map, or mapped twice: same name once case and punctuation are ignored.
  select p.id into found_id
  from public.places p
  where p.lat between p_lat - near_lat and p_lat + near_lat
    and p.lng between p_lng - near_lng and p_lng + near_lng
    and regexp_replace(lower(p.name), '[^[:alnum:]]+', '', 'g') = regexp_replace(lower(v_name), '[^[:alnum:]]+', '', 'g')
  order by abs(p.lat - p_lat) + abs(p.lng - p_lng)
  limit 1;
  if found_id is not null then
    return found_id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('upsert_place:' || me::text, 0));
  if (
    select count(*) from public.places p where p.created_by = me and p.created_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'slow down a little, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.places (source, source_id, name, address, lat, lng, created_by)
  values (
    v_source,
    v_id,
    v_name,
    nullif(left(btrim(coalesce(p_address, '')), 200), ''),
    p_lat,
    p_lng,
    me
  )
  on conflict (source, source_id) do nothing
  returning id into found_id;

  if found_id is null then
    select p.id into found_id from public.places p where p.source = v_source and p.source_id = v_id;
  end if;
  return found_id;
end;
$$;

-- Scores for search results, keyed by the exact ref each result carries.
create or replace function public.place_scores_by_ref(p_refs text[])
returns table (
  ref text,
  place_id uuid,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with refs as (
    select distinct r.ref,
      case when r.ref like 'apple:%' then 'apple' else 'osm' end as source,
      case when r.ref like 'apple:%' then substr(r.ref, 7) else r.ref end as source_id
    from unnest(p_refs[1:200]) as r (ref)
    where r.ref is not null
  ),
  known as (
    select p.id, refs.ref from public.places p join refs on p.source = refs.source and p.source_id = refs.source_id
  )
  select k.ref, s.place_id, s.avg_score, s.rating_count, s.circle_score, s.circle_count, s.my_score, s.want,
    s.late_night
  from known k
  join private.place_stats(array(select k2.id from known k2), (select auth.uid())) s on s.place_id = k.id;
$$;
