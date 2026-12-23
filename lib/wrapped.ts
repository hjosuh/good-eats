import { spotKey } from '@/lib/foodMap';
import { thumbPath } from '@/lib/imageSource';
import { localDate, mealOfHour, plateMeal } from '@/lib/meals';
import { reportError } from '@/lib/monitoring';
import { signPaths } from '@/lib/photos';
import { UNNAMED_PIN } from '@/lib/places';
import { buildRecap, buildYearRecap, spread, type Recap, type RecapPeriod, type RecapPlate, type YearRecap } from '@/lib/recap';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type PostTag } from '@/lib/types';

const PAGE = 1000;
const MAX_ROWS = 10000;
const FIELDS =
  'id, eaten_on, local_hour, created_at, place_id, location_name, location_lat, location_lng, food_path, dish, apple_music_title, apple_music_artist';
const EXTRAS = 'post_reactions(count), post_comments(count), place:places!posts_place_id_fkey(cuisine)';
/** Photos on the story's wall: three across, four down. */
const WALL = 12;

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
  apple_music_title: string | null;
  apple_music_artist: string | null;
  tags?: PostTag[];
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

async function loadPlates(userId: string, period: RecapPeriod) {
  const plates = (extras: boolean) => {
    const columns: string = `${FIELDS}, ${POST_TAGS}${extras ? `, ${EXTRAS}` : ''}`;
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
      with: (row.tags ?? []).map((tag) => (tag.profiles?.display_name || tag.profiles?.username || 'a foodie').toLowerCase()),
      dish: row.dish,
      cuisine: row.place?.cuisine,
      song: row.apple_music_title ? { title: row.apple_music_title, artist: row.apple_music_artist } : null,
    };
  });
  return { rows, plates: recapPlates, earlierSpots: new Set(before.flatMap((row) => spotKey(row) ?? [])) };
}

/** A month or year as the one shareable card. */
export async function loadRecap(userId: string, period: RecapPeriod): Promise<{ recap: Recap; photo: string | null }> {
  const { rows, plates, earlierSpots } = await loadPlates(userId, period);
  const recap = buildRecap(plates, period, earlierSpots, localDate());
  const loved = rows.find((row) => row.id === recap.mostLoved?.id);
  const photo = loved ? (await signPaths([loved.food_path])).get(loved.food_path) ?? null : null;
  return { recap, photo };
}

export type LovedPlate = { photo: string; responses: number; eatenOn: string; spot: string | null };

export type YearStory = {
  recap: YearRecap;
  loved: LovedPlate | null;
  /** Small photos from across the year, oldest first. */
  wall: string[];
  /** The photo on the closing card: the most loved plate, else the latest one. */
  cover: string | null;
};

/** A year as the full-screen story. */
export async function loadYearStory(userId: string, period: RecapPeriod): Promise<YearStory> {
  const { rows, plates, earlierSpots } = await loadPlates(userId, period);
  const recap = buildYearRecap(plates, period, earlierSpots, localDate());
  const lovedRow = rows.find((row) => row.id === recap.mostLoved?.id);
  const coverPath = (lovedRow ?? rows[rows.length - 1])?.food_path;
  const wallPaths = spread(rows, WALL).map((row) => row.food_path);
  // The numbers are the story; if photos can't be signed, the slides that need them are left out.
  const urls = await signPaths([coverPath, ...wallPaths.map(thumbPath)])
    .then(async (signed) => {
      // Plates from before thumbnails only have the full photo.
      const full = await signPaths(wallPaths.filter((path) => !signed.has(thumbPath(path))));
      return new Map([...signed, ...full]);
    })
    .catch((err) => {
      reportError(err, { where: 'wrapped photos' });
      return new Map<string, string>();
    });
  const cover = (coverPath && urls.get(coverPath)) || null;
  return {
    recap,
    cover,
    loved:
      lovedRow && cover && recap.mostLoved
        ? {
            photo: cover,
            responses: recap.mostLoved.responses,
            eatenOn: lovedRow.eaten_on,
            spot: lovedRow.location_name?.trim() || null,
          }
        : null,
    wall: wallPaths.flatMap((path) => urls.get(thumbPath(path)) ?? urls.get(path) ?? []),
  };
}
