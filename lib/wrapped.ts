import { foodSpots, spotKey } from '@/lib/foodMap';
import { CITIES } from '@/lib/globe/cities';
import { thumbPath } from '@/lib/imageSource';
import { buildJourney, cityAt, kmApart, parseCities, tourOf, type Journey } from '@/lib/journey';
import { localDate, mealOfHour, plateMeal } from '@/lib/meals';
import { reportError } from '@/lib/monitoring';
import { signPaths } from '@/lib/photos';
import { UNNAMED_PIN } from '@/lib/places';
import {
  buildPlansRecap,
  buildYearRecap,
  freshPicker,
  postedPeriods,
  spread,
  type PlansRecap,
  type RecapPeriod,
  type RecapPlan,
  type RecapPlate,
  type YearRecap,
} from '@/lib/recap';
import { supabase } from '@/lib/supabase';

const PAGE = 1000;
const MAX_ROWS = 10000;
const FIELDS =
  'id, eaten_on, local_hour, created_at, place_id, location_name, location_lat, location_lng, food_path, dish';
const EXTRAS = 'post_reactions(count), post_comments(count), place:places!posts_place_id_fkey(cuisine)';
/** Who you ate with, with their profile photo. */
const TAGS = 'tags:post_tags(profiles:profiles!post_tags_user_id_fkey(username, display_name, avatar_url))';
/** Photos in the story's stack. */
const STACK = 8;

type Tag = { profiles: { username: string; display_name: string | null; avatar_url: string | null } | null };

type Row = {
  id: string;
  eaten_on: string;
  local_hour: number | null;
  created_at: string;
  place_id: string | null;
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  food_path: string;
  dish: string | null;
  tags?: Tag[];
  post_reactions?: { count: number }[];
  post_comments?: { count: number }[];
  place?: { cuisine: string | null } | null;
};

async function pagedRows<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const { data, error } = await build(offset, offset + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

/** The day of every plate you've posted, to know which months and years have something to show. */
export async function loadPostedDays(userId: string): Promise<string[]> {
  const rows = await pagedRows<{ eaten_on: string }>((from, to) =>
    supabase
      .from('posts')
      .select('eaten_on')
      .eq('user_id', userId)
      .order('eaten_on', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );
  return rows.map((row) => row.eaten_on);
}

function tagName(tag: Tag) {
  return (tag.profiles?.display_name || tag.profiles?.username || 'a foodie').toLowerCase();
}

async function loadPlates(userId: string, period: RecapPeriod) {
  const plates = (extras: boolean) => {
    const columns: string = `${FIELDS}, ${TAGS}${extras ? `, ${EXTRAS}` : ''}`;
    return pagedRows<Row>((from, to) =>
      supabase
        .from('posts')
        .select(columns)
        .eq('user_id', userId)
        .gte('eaten_on', period.start)
        .lt('eaten_on', period.end)
        .order('eaten_on', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    );
  };
  const earlier = pagedRows<Pick<Row, 'id' | 'eaten_on' | 'place_id' | 'location_name' | 'location_lat' | 'location_lng'>>(
    (from, to) =>
      supabase
        .from('posts')
        .select('id, eaten_on, place_id, location_name, location_lat, location_lng')
        .eq('user_id', userId)
        .lt('eaten_on', period.start)
        .not('location_lat', 'is', null)
        .order('id', { ascending: true })
        .range(from, to)
  );
  // Reactions, comments and cuisines are a nice extra; without them the rest of the recap still works.
  const [rows, before] = await Promise.all([
    plates(true).catch((err) => {
      reportError(err, { where: 'recap extras' });
      return plates(false);
    }),
    earlier,
  ]);
  const recapPlates: RecapPlate[] = rows.map((row) => {
    const hour = typeof row.local_hour === 'number' ? row.local_hour : new Date(row.created_at).getHours();
    return {
      id: row.id,
      eaten_on: row.eaten_on,
      spot: spotKey(row),
      spotName: row.location_name?.trim() || (spotKey(row) ? UNNAMED_PIN : null),
      meal: plateMeal(row),
      late: mealOfHour(hour) === 'late',
      responses: (row.post_reactions?.[0]?.count ?? 0) + (row.post_comments?.[0]?.count ?? 0),
      with: (row.tags ?? []).map(tagName),
      dish: row.dish,
      cuisine: row.place?.cuisine,
    };
  });
  return { rows, plates: recapPlates, earlierSpots: new Set(before.flatMap((row) => spotKey(row) ?? [])) };
}

/** The plans of a period that you were marked as coming to. Ones nobody ended aren't counted. */
async function loadPlans(userId: string, period: RecapPeriod): Promise<RecapPlan[]> {
  // A plan belongs to the local day it started on.
  const at = (day: string) => new Date(`${day}T00:00:00`).toISOString();
  type PlanRow = {
    creator_id: string;
    plus_ones: string[];
    members: { user_id: string; attended: boolean | null; plus_ones: string[]; profile: Tag['profiles'] }[];
  };
  const rows = await pagedRows<PlanRow>((from, to) =>
    supabase
      .from('plans')
      .select('creator_id, plus_ones, members:plan_members(user_id, attended, plus_ones, profile:profiles(username, display_name, avatar_url))')
      .not('ended_at', 'is', null)
      .gte('starts_at', at(period.start))
      .lt('starts_at', at(period.end))
      .order('starts_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
  return rows
    .filter((plan) => plan.members.some((m) => m.user_id === userId && m.attended))
    .map((plan) => ({
      mine: plan.creator_id === userId,
      with: plan.members
        .filter((m) => m.attended && m.user_id !== userId && m.profile)
        .map((m) => ({ id: m.user_id, name: tagName({ profiles: m.profile }), avatar: m.profile?.avatar_url ?? null })),
      plusOnes: plan.members.reduce((sum, m) => sum + m.plus_ones.length, plan.plus_ones.length),
    }));
}

export type StoryPhoto = {
  url: string;
  /** The small copy, or the full photo for plates from before there were small ones. */
  small: string;
  day: string;
  caption: string | null;
};

/** Signs the photos of these plates, and hands back a way to look each one up. */
async function signPhotos(rows: (Row | undefined)[]) {
  const paths = [...new Set(rows)].flatMap((row) => (row ? [row.food_path, thumbPath(row.food_path)] : []));
  // The numbers are the story; if photos can't be signed, it's told in plain color.
  const urls = await signPaths(paths).catch((err) => {
    reportError(err, { where: 'wrapped photos' });
    return new Map<string, string>();
  });
  return (row: Row | undefined): StoryPhoto | null => {
    const url = row && urls.get(row.food_path);
    if (!url) return null;
    return {
      url,
      small: urls.get(thumbPath(row.food_path)) ?? url,
      day: row.eaten_on,
      caption: row.dish?.trim() || row.location_name?.trim() || null,
    };
  };
}

/** One day of a month you posted on, with its most loved plate. */
export type MonthDay = { date: string; plates: number; photo: StoryPhoto | null };

export type MonthStory = {
  recap: YearRecap;
  /** The days you posted on, in order. */
  days: MonthDay[];
  /** The most loved plate, else the latest one. */
  cover: StoryPhoto | null;
  /** What the most loved plate was, when anyone reacted to one. */
  loved: string | null;
};

/** A month as its shareable card. */
export async function loadMonthStory(userId: string, period: RecapPeriod): Promise<MonthStory> {
  const { rows, plates, earlierSpots } = await loadPlates(userId, period);
  const recap = buildYearRecap(plates, period, earlierSpots, localDate());
  const responses = new Map(plates.map((plate) => [plate.id, plate.responses]));
  const byDay = new Map<string, Row[]>();
  for (const row of rows) byDay.set(row.eaten_on, [...(byDay.get(row.eaten_on) ?? []), row]);
  const best = [...byDay].map(([date, eaten]) => ({
    date,
    plates: eaten.length,
    row: eaten.reduce((top, row) => ((responses.get(row.id) ?? 0) > (responses.get(top.id) ?? 0) ? row : top)),
  }));
  const lovedRow = rows.find((row) => row.id === recap.mostLoved?.id);
  const coverRow = lovedRow ?? rows[rows.length - 1];
  const photo = await signPhotos([coverRow, ...best.map((day) => day.row)]);
  return {
    recap,
    days: best.map(({ row, ...day }) => ({ ...day, photo: photo(row) })),
    cover: photo(coverRow),
    loved: lovedRow?.dish?.trim() || lovedRow?.location_name?.trim() || null,
  };
}

export type YearStory = {
  recap: YearRecap;
  /** The most loved plate, else the latest one. It opens the story and is on the closing cards. */
  cover: StoryPhoto | null;
  loved: (StoryPhoto & { responses: number }) | null;
  /** Photos from across the year, oldest first. */
  stack: StoryPhoto[];
  /** One for each of `recap.months`, `recap.topSpots` and `recap.topCompanions`, in their order. */
  months: (StoryPhoto | null)[];
  spots: (StoryPhoto | null)[];
  people: (StoryPhoto | null)[];
  /** One for each meal in `recap.mealChoices` you've posted. */
  meals: Record<string, StoryPhoto | null>;
  /** A plate of your favorite cuisine, else of your go-to order. */
  taste: StoryPhoto | null;
  /** Avatar paths of the foodies you ate with, by the name the recap uses. */
  faces: Record<string, string | null>;
  plans: PlansRecap;
  /** Every city you ate in, and a plate from each one the globe stops at, by the stop's key. */
  journey: Journey;
  views: Record<string, StoryPhoto | null>;
};

const same = (a: string | null | undefined, b: string | undefined) => !!b && a?.trim().toLowerCase() === b.toLowerCase();

/** A year as the full-screen story. */
export async function loadYearStory(userId: string, period: RecapPeriod): Promise<YearStory> {
  const [{ rows, plates, earlierSpots }, plans] = await Promise.all([
    loadPlates(userId, period),
    // Without them the story just has no plans slide.
    loadPlans(userId, period).catch((err): RecapPlan[] => {
      reportError(err, { where: 'wrapped plans' });
      return [];
    }),
  ]);
  const recap = buildYearRecap(plates, period, earlierSpots, localDate());
  const coverRow = rows.find((row) => row.id === recap.mostLoved?.id) ?? rows[rows.length - 1];
  const cuisine = recap.topCuisines[0]?.name;

  const pick = freshPicker(rows);
  if (coverRow) pick((row) => row === coverRow);
  // The slides with one big photo choose first, while there's the most to choose from.
  const tasteRow = pick((row) => (cuisine ? same(row.place?.cuisine, cuisine) : same(row.dish, recap.topDish?.name)));
  const mealRows = recap.mealChoices.map((meal) => pick((row) => plateMeal(row) === meal));
  const spotRows = recap.topSpots.map(({ key }) => pick((row) => spotKey(row) === key));
  const peopleRows = recap.topCompanions.map(({ name }) => pick((row) => (row.tags ?? []).some((tag) => same(tagName(tag), name))));
  const monthRows = postedPeriods(rows.map((row) => row.eaten_on), 'month')
    .reverse()
    .map(({ period: month }) => pick((row) => row.eaten_on >= month.start && row.eaten_on < month.end));
  const stackRows = spread(rows, STACK);
  const cities = parseCities(CITIES);
  const journey = buildJourney(foodSpots(rows), cities);
  const viewed = tourOf(journey.stops).map((i) => journey.stops[i]);
  const viewRows = viewed.map((stop) =>
    pick((row) => {
      if (!spotKey(row)) return false;
      const at = { lat: row.location_lat as number, lng: row.location_lng as number };
      const city = cityAt(cities, at);
      return city ? city.lat === stop.lat && city.lng === stop.lng : !stop.city && kmApart(at, stop) < 60;
    })
  );

  const photo = await signPhotos([coverRow, tasteRow, ...mealRows, ...spotRows, ...peopleRows, ...monthRows, ...stackRows, ...viewRows]);
  const cover = photo(coverRow);
  return {
    recap,
    cover,
    loved: cover && recap.mostLoved ? { ...cover, responses: recap.mostLoved.responses } : null,
    stack: stackRows.flatMap((row) => photo(row) ?? []),
    months: monthRows.map(photo),
    spots: spotRows.map(photo),
    people: peopleRows.map(photo),
    meals: Object.fromEntries(recap.mealChoices.map((meal, i) => [meal, photo(mealRows[i])])),
    taste: photo(tasteRow),
    faces: Object.fromEntries(rows.flatMap((row) => row.tags ?? []).map((tag) => [tagName(tag), tag.profiles?.avatar_url ?? null])),
    plans: buildPlansRecap(plans),
    journey,
    views: Object.fromEntries(viewed.map((stop, i) => [stop.key, photo(viewRows[i])])),
  };
}

/** The latest plate of a period, for the story's poster. */
export async function loadPosterPhoto(userId: string, period: RecapPeriod): Promise<string | null> {
  const { data, error } = await supabase
    .from('posts')
    .select('food_path')
    .eq('user_id', userId)
    .gte('eaten_on', period.start)
    .lt('eaten_on', period.end)
    .order('eaten_on', { ascending: false })
    .order('id', { ascending: true })
    .limit(1);
  if (error) throw error;
  const path = data?.[0]?.food_path;
  return path ? (await signPaths([path])).get(path) ?? null : null;
}
