-- Better cuisine labels: a spot no longer waits for a review to say what it serves.
--
--   * 41 more cuisines to pick from.
--   * places.map_cuisine holds what a spot's name, or the map it came from, says it serves. It labels the spot until a
--     reviewer picks something, and "other" no longer counts as a pick when the map knows better.
--   * When a name plainly says boba, coffee, ice cream, donuts or juice, that stays the label over a country picked by
--     one or two reviewers ("rok coffee and tea" is a cafe, not japanese). Their reviews keep what they picked.
--   * The map's cuisine filter also finds the kinds within a cuisine (japanese finds ramen and sushi) and spots a
--     reviewer gave that cuisine.
--
-- Every app version keeps working: older ones call upsert_place without the new arguments and show no label for a
-- cuisine they don't know yet.

alter domain public.cuisine drop constraint cuisine_check;
alter domain public.cuisine add constraint cuisine_check check (
  value in (
    'african', 'american', 'asian', 'brazilian', 'british', 'burmese', 'cambodian', 'caribbean', 'chinese',
    'cuban', 'eastern european', 'ethiopian', 'filipino', 'french', 'german', 'greek', 'hawaiian', 'indian',
    'indonesian', 'italian', 'japanese', 'korean', 'lao', 'latin american', 'malaysian', 'mediterranean',
    'mexican', 'middle eastern', 'nepalese', 'pakistani', 'peruvian', 'portuguese', 'spanish', 'taiwanese',
    'thai', 'turkish', 'vietnamese', 'bbq', 'breakfast', 'burgers', 'chicken', 'diner', 'dumplings',
    'fast food', 'hot pot', 'noodles', 'pizza', 'poke', 'ramen', 'salads', 'sandwiches', 'seafood', 'southern',
    'steakhouse', 'sushi', 'vegan', 'bagels', 'bakery', 'bar', 'boba', 'cafe', 'dessert', 'donuts',
    'ice cream', 'juice', 'other'
  )
);

alter table public.places add column map_cuisine public.cuisine;
comment on column public.places.map_cuisine is
  'What the name or the map says the spot serves; places.cuisine is the label people see.';

-- The rules in lib/spotKind.ts, in the same order (\y is Postgres for \b). tests/cuisines.test.mjs compares them.
create table private.cuisine_rules (
  rank smallint primary key,
  cuisine public.cuisine not null,
  pattern text not null,
  -- Too loose to trust in a name ("chili's grill & bar").
  tags_only boolean not null
);
alter table private.cuisine_rules enable row level security;
revoke all on table private.cuisine_rules from public, anon, authenticated;

insert into private.cuisine_rules (rank, cuisine, pattern, tags_only) values
  (1, 'boba', '\y(heytea|kung fu tea|gong cha|sharetea|tiger sugar|coco fresh|chatime|yi fang|molly tea|chagee|ding tea|vivi bubble tea|happy lemon|teazzi|feng cha|presotea|moge tee|mixue|xing fu tang|machi machi|boba guys|wushiland)\y', false),
  (2, 'fast food', '\y(mcdonalds|burger king|wendys|arbys|jack in the box|carls jr|hardees|white castle|sonic drive in)\y', false),
  (3, 'burgers', '\y(shake shack|five guys|in n out|whataburger|smashburger)\y', false),
  (4, 'chicken', '\y(kfc|popeyes|chick fil a|raising canes|wingstop|zaxbys|daves hot chicken)\y', false),
  (5, 'mexican', '\y(chipotle|qdoba|taco bell|del taco)\y', false),
  (6, 'pizza', '\y(dominos|papa johns|papa ginos|little caesars)\y', false),
  (7, 'sandwiches', '^subway$|\y(jimmy johns|jersey mikes|potbelly|quiznos|firehouse subs)\y', false),
  (8, 'chinese', '\y(panda express|pf changs|nan xiang)\y', false),
  (9, 'dumplings', '\y(din tai fung)\y', false),
  (10, 'hot pot', '\y(haidilao)\y', false),
  (11, 'korean', '\y(bonchon|bb q chicken)\y', false),
  (12, 'japanese', '\y(gyu kaku|marugame)\y', false),
  (13, 'filipino', '\y(jollibee)\y', false),
  (14, 'thai', '\y(fish cheeks)\y', false),
  (15, 'middle eastern', '\y(halal guys)\y', false),
  (16, 'breakfast', '\y(ihop|waffle house)\y', false),
  (17, 'diner', '\y(dennys)\y', false),
  (18, 'italian', '\y(olive garden)\y', false),
  (19, 'steakhouse', '\y(texas roadhouse|outback|longhorn)\y', false),
  (20, 'salads', '\y(sweetgreen)\y', false),
  (21, 'ice cream', '\y(baskin robbins|dairy queen|ben jerrys|orange leaf|menchies|pinkberry)\y', false),
  (22, 'donuts', '\y(krispy kreme)\y', false),
  (23, 'dessert', '\y(crumbl|insomnia cookies)\y', false),
  (24, 'bakery', '\y(auntie annes|paris baguette|tous les jours|85c|panera)\y', false),
  (25, 'cafe', '\y(starbucks|dunkin|peets|tim hortons|blue bottle)\y', false),
  (26, 'sushi', '\y(sushi|omakase)\y', false),
  (27, 'ramen', '\y(ramen)\y', false),
  (28, 'korean', '\y(korean|bibimbap|kbbq)\y', false),
  (29, 'vietnamese', '\y(vietnamese|vietnam|pho|banh mi)\y', false),
  (30, 'pizza', '\y(pizza|pizzeria|pizzas)\y', false),
  (31, 'hot pot', '\y(hot ?pot|shabu|malatang|mala tang)\y', false),
  (32, 'taiwanese', '\y(taiwanese|taiwan)\y', false),
  (33, 'nepalese', '\y(nepal|nepali|nepalese|himalayan?|tibetan|momos?)\y', false),
  (34, 'dumplings', '\y(dumplings?|dim sum|bao|xiao ?long ?bao)\y', false),
  (35, 'chinese', '\y(chinese|china|szechuan|sichuan|hunan|cantonese|shanghai|xian|wok)\y', false),
  (36, 'thai', '\y(thai)\y', false),
  (37, 'lao', '\y(lao|laotian)\y', false),
  (38, 'cambodian', '\y(cambodian|khmer)\y', false),
  (39, 'burmese', '\y(burmese|burma)\y', false),
  (40, 'filipino', '\y(filipino|lechon|lumpia)\y', false),
  (41, 'indonesian', '\y(indonesian|padang)\y', false),
  (42, 'malaysian', '\y(malaysian?|singaporean|laksa)\y', false),
  (43, 'peruvian', '\y(peruvian|ceviche)\y', false),
  (44, 'brazilian', '\y(brazilian|churrascaria|rodizio)\y', false),
  (45, 'cuban', '\y(cuban|cubano|havana)\y', false),
  (46, 'caribbean', '\y(caribbean|jamaican|jerk|haitian|trinidadian|dominican|puerto rican)\y', false),
  (47, 'mexican', '\y(mexican|tex mex|tacos?|taqueria|burritos?|cantina|quesadillas?|birria)\y', false),
  (48, 'latin american', '\y(latin|latin american|salvadoran|pupusas?|pupuseria|colombian|venezuelan|argentinian|empanadas?|arepas?)\y', false),
  (49, 'burgers', '\y(burgers?)\y', false),
  (50, 'fast food', '\y(hot ?dogs?)\y', false),
  (51, 'pakistani', '\y(pakistani|nihari)\y', false),
  (52, 'indian', '\y(indian|india|curry|tandoori?|tandoor|masala|biryani|dosa)\y', false),
  (53, 'japanese', '\y(japanese|izakaya|teriyaki|hibachi|yakitori|udon|soba|tonkatsu)\y', false),
  (54, 'poke', '\y(poke)\y', false),
  (55, 'hawaiian', '\y(hawaiian)\y', false),
  (56, 'bbq', '\y(bbq|barbecue|barbeque|smokehouse)\y', false),
  (57, 'southern', '\y(soul food|southern|cajun|creole)\y', false),
  (58, 'steakhouse', '\y(steak\w*|chophouse)\y', false),
  (59, 'seafood', '\y(seafood|oysters?|lobsters?|clams?|crabs?|fish|raw bar)\y', false),
  (60, 'chicken', '\y(chicken|wings?|rotisserie)\y', false),
  (61, 'bagels', '\y(bagels?)\y', false),
  (62, 'sandwiches', '\y(sandwich(es)?|subs?|deli|delicatessen|hoagies?|grinders?)\y', false),
  (63, 'donuts', '\y(donuts?|doughnuts?)\y', false),
  (64, 'boba', '\y(boba|bubble tea|milk tea)\y', false),
  (65, 'ice cream', '\y(ice cream|creamery|gelato|gelateria|frozen yogurt|froyo)\y', false),
  (66, 'diner', '\y(diner)\y', false),
  (67, 'breakfast', '\y(breakfast|brunch|pancakes?|waffles?|crepes?)\y', false),
  (68, 'greek', '\y(greek|gyros?|souvlaki)\y', false),
  (69, 'turkish', '\y(turkish|doner)\y', false),
  (70, 'middle eastern', '\y(middle eastern|lebanese|falafel|kebabs?|kabobs?|shawarma|persian|israeli|halal food)\y', false),
  (71, 'mediterranean', '\y(mediterranean)\y', false),
  (72, 'spanish', '\y(spanish|tapas|paella)\y', false),
  (73, 'portuguese', '\y(portuguese)\y', false),
  (74, 'ethiopian', '\y(ethiopian|eritrean)\y', false),
  (75, 'african', '\y(african|moroccan|nigerian|senegalese|jollof)\y', false),
  (76, 'german', '\y(german|bavarian|schnitzel|bratwurst)\y', false),
  (77, 'eastern european', '\y(polish|pierogi|russian|ukrainian|georgian)\y', false),
  (78, 'british', '\y(british)\y', false),
  (79, 'vegan', '\y(vegan|vegetarian|plant based)\y', false),
  (80, 'salads', '\y(salads?)\y', false),
  (81, 'juice', '\y(juice|juicery|juices|smoothies?|acai)\y', false),
  (82, 'italian', '\y(italian|trattoria|osteria|ristorante|pasta)\y', false),
  (83, 'french', '\y(french|brasserie)\y', false),
  (84, 'asian', '\y(asian|pan asian)\y', false),
  (85, 'noodles', '\y(noodles?)\y', false),
  (86, 'bakery', '\y(bakery|bakehouse|bakeshop|patisserie|boulangerie|bread|pastry|pretzels?)\y', false),
  (87, 'dessert', '\y(desserts?|cakes?|cupcakes?|cookies?|sweets|chocolate|chocolatier)\y', false),
  (88, 'cafe', '\y(coffee|cafe|espresso|roasters?|tea house|teahouse|tea|matcha)\y', false),
  (89, 'american', '\y(american)\y', false),
  (90, 'fast food', '\y(fast food)\y', false),
  (91, 'bar', '\y(brewing|brewery|brewpub|taproom|beer|biergarten)\y', true),
  (92, 'bar', '\y(pub|tavern|ale ?house)\y', true),
  (93, 'bar', '\y(wine|winery|vineyard)\y', true),
  (94, 'bar', '\y(sports bar|cocktail bar|wine bar)\y', false),
  (95, 'bar', '\y(bar|cocktails?|lounge|nightlife|distillery)\y', true);

-- Lowercase words without accents or punctuation, like `plain` in lib/spotKind.ts.
create function private.plain_words(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(normalize(lower(coalesce(p_value, '')), NFD), '[\u0300-\u036f''’.]', '', 'g'),
    '[\s_;/&+-]+', ' ', 'g'
  ));
$$;

-- A well-known name (the first 25 rules), else the map's cuisine tags, else the name, else the map's kind of place.
create function private.guess_cuisine(p_name text, p_tags text[] default null, p_category text default null)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select r.cuisine::text from private.cuisine_rules r
      where r.rank <= 25 and private.plain_words(p_name) ~ r.pattern
      order by r.rank limit 1
    ),
    (
      select r.cuisine::text
      from unnest(p_tags[1:4]) with ordinality as t (tag, n)
      join private.cuisine_rules r on private.plain_words(left(t.tag, 40)) ~ r.pattern
      order by t.n, r.rank limit 1
    ),
    (
      select r.cuisine::text from private.cuisine_rules r
      where not r.tags_only and private.plain_words(p_name) ~ r.pattern
      order by r.rank limit 1
    ),
    (
      select r.cuisine::text from private.cuisine_rules r
      where private.plain_words(left(p_category, 40)) ~ r.pattern
      order by r.rank limit 1
    )
  );
$$;

-- Where food comes from, as opposed to a dish or a kind of place.
create function private.is_origin(p_cuisine text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_cuisine in (
    'african', 'american', 'asian', 'brazilian', 'british', 'burmese', 'cambodian', 'caribbean', 'chinese',
    'cuban', 'eastern european', 'ethiopian', 'filipino', 'french', 'german', 'greek', 'hawaiian', 'indian',
    'indonesian', 'italian', 'japanese', 'korean', 'lao', 'latin american', 'malaysian', 'mediterranean',
    'mexican', 'middle eastern', 'nepalese', 'pakistani', 'peruvian', 'portuguese', 'spanish', 'taiwanese',
    'thai', 'turkish', 'vietnamese'
  );
$$;

-- Whether a cuisine is the wanted one or a kind of it.
create function private.cuisine_within(p_cuisine text, p_wanted text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_cuisine = p_wanted or p_cuisine = any (case p_wanted
    when 'japanese' then array['ramen', 'sushi']
    when 'chinese' then array['dumplings']
    when 'mediterranean' then array['greek', 'middle eastern', 'turkish']
    when 'middle eastern' then array['turkish']
    when 'latin american' then array['brazilian', 'cuban', 'mexican', 'peruvian']
    when 'caribbean' then array['cuban']
    when 'african' then array['ethiopian']
    when 'bakery' then array['bagels', 'donuts']
    when 'dessert' then array['donuts', 'ice cream']
    else '{}'::text[]
  end);
$$;

-- Picks the label people see from the reviews and the guess.
create function private.label_place(p_place uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with picks as (
    select r.cuisine::text as cuisine, count(*) as votes
    from public.place_reviews r
    where r.place_id = p_place and r.cuisine is not null
    group by r.cuisine::text
  ),
  top as (
    select cuisine, votes from picks where cuisine <> 'other' order by votes desc, cuisine limit 1
  )
  update public.places pl
  set cuisine = case
    when private.is_origin((select cuisine from top))
      and (select votes from top) < 3
      and (
        pl.map_cuisine in ('boba', 'donuts', 'ice cream', 'juice')
        or (pl.map_cuisine = 'cafe' and private.plain_words(pl.name) ~ '\y(coffee|espresso|roasters?|tea)\y')
      )
      then pl.map_cuisine::text
    else coalesce((select cuisine from top), pl.map_cuisine::text, (select cuisine from picks where cuisine = 'other'))
  end
  where pl.id = p_place;
$$;

create or replace function private.refresh_place_tags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if tg_op = 'DELETE' then
    target := old.place_id;
  else
    target := new.place_id;
  end if;

  perform private.label_place(target);
  update public.places pl
  set price = (
    select mode() within group (order by r.price)
    from public.place_reviews r
    where r.place_id = target and r.price is not null
  )
  where pl.id = target;
  return null;
end;
$$;

revoke all on function private.plain_words(text) from public, anon, authenticated;
revoke all on function private.guess_cuisine(text, text[], text) from public, anon, authenticated;
revoke all on function private.is_origin(text) from public, anon, authenticated;
revoke all on function private.cuisine_within(text, text) from public, anon, authenticated;
revoke all on function private.label_place(uuid) from public, anon, authenticated;

-- Adding a spot also takes what the map says it serves. Dropped first, so there's one version to call.
drop function public.upsert_place(text, text, double precision, double precision, text);
create function public.upsert_place(
  p_source_id text,
  p_name text,
  p_lat double precision,
  p_lng double precision,
  p_address text default null,
  p_cuisines text[] default null,
  p_category text default null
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
  v_cuisine text := private.guess_cuisine(v_name, p_cuisines, p_category);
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
    -- A map that knows more than the one the spot first came from fills in a missing guess.
    if v_cuisine is not null then
      update public.places p set map_cuisine = v_cuisine where p.id = found_id and p.map_cuisine is null;
      if found then perform private.label_place(found_id); end if;
    end if;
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
    -- A map that knows more than the one the spot first came from fills in a missing guess.
    if v_cuisine is not null then
      update public.places p set map_cuisine = v_cuisine where p.id = found_id and p.map_cuisine is null;
      if found then perform private.label_place(found_id); end if;
    end if;
    return found_id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('upsert_place:' || me::text, 0));
  if (
    select count(*) from public.places p where p.created_by = me and p.created_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'slow down a little, try again in a bit' using errcode = 'P0001';
  end if;

  insert into public.places (source, source_id, name, address, lat, lng, created_by, map_cuisine, cuisine)
  values (
    v_source,
    v_id,
    v_name,
    nullif(left(btrim(coalesce(p_address, '')), 200), ''),
    p_lat,
    p_lng,
    me,
    v_cuisine,
    v_cuisine
  )
  on conflict (source, source_id) do nothing
  returning id into found_id;

  if found_id is null then
    select p.id into found_id from public.places p where p.source = v_source and p.source_id = v_id;
  end if;
  return found_id;
end;
$$;
revoke all on function public.upsert_place(text, text, double precision, double precision, text, text[], text)
  from public, anon;
grant execute on function public.upsert_place(text, text, double precision, double precision, text, text[], text)
  to authenticated;

create or replace function public.explore_places(
  p_south double precision,
  p_west double precision,
  p_north double precision,
  p_east double precision,
  p_cuisine text default null,
  p_price smallint default null,
  p_circle boolean default false,
  p_late_night boolean default false,
  p_want boolean default false,
  p_limit integer default 150,
  p_vibe text default null
)
returns table (
  id uuid,
  name text,
  address text,
  lat double precision,
  lng double precision,
  cuisine text,
  price smallint,
  avg_score numeric,
  rating_count integer,
  circle_score numeric,
  circle_count integer,
  my_score numeric,
  want boolean,
  late_night boolean,
  vibes text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with box as (
    select p.*
    from public.places p
    where p.lat between least(p_south, p_north) and greatest(p_south, p_north)
      and case
        when p_west <= p_east then p.lng between p_west and p_east
        else p.lng >= p_west or p.lng <= p_east
      end
  )
  select b.id, b.name, b.address, b.lat, b.lng, b.cuisine::text, b.price, s.avg_score, s.rating_count, s.circle_score,
    s.circle_count, s.my_score, s.want, s.late_night, b.vibes
  from box b
  join private.place_stats(array(select b2.id from box b2), (select auth.uid())) s on s.place_id = b.id
  where (s.rating_count > 0 or s.want)
    and (
      p_cuisine is null
      or private.cuisine_within(b.cuisine::text, p_cuisine)
      or exists (
        select 1 from public.place_reviews r
        where r.place_id = b.id and private.cuisine_within(r.cuisine::text, p_cuisine)
      )
    )
    and (p_price is null or b.price = p_price)
    and (not coalesce(p_circle, false) or s.circle_score >= 4.0)
    and (not coalesce(p_late_night, false) or s.late_night)
    and (not coalesce(p_want, false) or s.want)
    and (p_vibe is null or p_vibe = any (b.vibes))
  order by s.circle_count desc, s.rating_count desc, s.avg_score desc nulls last, b.name
  limit least(greatest(coalesce(p_limit, 150), 1), 300);
$$;

-- Label the spots already saved. These names don't say what they serve, so they were looked up by hand.
update public.places p set map_cuisine = private.guess_cuisine(p.name);
update public.places p
set map_cuisine = k.cuisine
from (values
  ('osm', 'W29568736', 'vietnamese'), -- Ba Le Dorchester
  ('osm', 'N4129351431', 'mediterranean'), -- Bacari Silverlake
  ('apple', 'I8DC08739FBA66289', 'breakfast'), -- Bea Bea's
  ('osm', 'N980049795', 'sandwiches'), -- Clancey's
  ('apple', 'I8B4F9A4A919D094E', 'chinese'), -- DaHua skewer Restaurant
  ('apple', 'IA364A8C60C855E', 'nepalese'), -- Durbar Square Restaurant
  ('osm', 'N12451563501', 'chinese'), -- Hei La Moon
  ('osm', 'W203511313', 'mediterranean'), -- Kassabs
  ('osm', 'N2712066273', 'southern'), -- Pies 'n' Thighs
  ('osm', 'N14085874809', 'salads'), -- pink carrot
  ('apple', 'IB745ED63074D0FBE', 'hot pot'), -- Soup Zen
  ('apple', 'I136BEAA0E48A0988', 'american'), -- Speaker's Corner Bistro
  ('apple', 'IB6258D431D85947A', 'chinese')  -- Xie Bao
) as k (source, source_id, cuisine)
where p.source = k.source and p.source_id = k.source_id;
select private.label_place(p.id) from public.places p;
