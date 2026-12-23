// Pure helpers for monthly and yearly recaps. No imports, so `node --test` can load this file directly.
// A recap counts what you ate, where and when. It never counts streaks or missed days against you.

export type RecapKind = 'month' | 'year';

export type RecapPeriod = { kind: RecapKind; start: string; end: string };

export type RecapPlate = {
  id: string;
  eaten_on: string;
  /** Grouping key for where it was eaten (see lib/foodMap spotKey), or null with no location. */
  spot: string | null;
  spotName: string | null;
  /** The meal's name, like "dinner". */
  meal: string;
  late: boolean;
  /** Reactions plus comments from foodies. */
  responses: number;
  /** Names of foodies tagged as eating with you. */
  with: string[];
  /** What you ordered, the spot's cuisine and the plate's song, when they're known. Only the yearly wrapped uses them. */
  dish?: string | null;
  cuisine?: string | null;
  song?: { title: string; artist: string | null } | null;
};

export type Recap = {
  plates: number;
  days: number;
  /** Days in the period so far (the whole period once it's over). */
  daysSoFar: number;
  spots: number;
  newSpots: number;
  lateNights: number;
  topSpot: { name: string; count: number } | null;
  topMeal: { meal: string; count: number } | null;
  topWeekday: { day: string; count: number } | null;
  topCompanion: { name: string; count: number } | null;
  mostLoved: { id: string; responses: number } | null;
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WEEKDAYS = ['sundays', 'mondays', 'tuesdays', 'wednesdays', 'thursdays', 'fridays', 'saturdays'];

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** The month or year that contains `day` (YYYY-MM-DD). `end` is the first day after it. */
export function recapPeriod(kind: RecapKind, day: string): RecapPeriod {
  const year = Number(day.slice(0, 4));
  if (kind === 'year') return { kind, start: `${year}-01-01`, end: `${year + 1}-01-01` };
  const month = Number(day.slice(5, 7));
  const start = `${year}-${pad(month)}-01`;
  const end = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  return { kind, start, end };
}

export function periodLabel(period: RecapPeriod): string {
  const year = period.start.slice(0, 4);
  return period.kind === 'year' ? year : `${MONTHS[Number(period.start.slice(5, 7)) - 1]} ${year}`;
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function leader(counts: Map<string, number>): { key: string; count: number } | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, count] of counts) {
    if (!best || count > best.count || (count === best.count && key < best.key)) best = { key, count };
  }
  return best;
}

function bump(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/**
 * The numbers on a recap card. `earlierSpots` holds the spot keys you'd eaten at before the period began, so a
 * spot only counts as new the first time.
 */
export function buildRecap(plates: RecapPlate[], period: RecapPeriod, earlierSpots: Set<string>, today: string): Recap {
  const inPeriod = plates.filter((p) => p.eaten_on >= period.start && p.eaten_on < period.end);
  const days = new Set(inPeriod.map((p) => p.eaten_on));
  const spots = new Map<string, number>();
  const spotNames = new Map<string, string>();
  const meals = new Map<string, number>();
  const weekdays = new Map<string, number>();
  const companions = new Map<string, number>();
  const lateDays = new Set<string>();
  let mostLoved: Recap['mostLoved'] = null;

  for (const plate of inPeriod) {
    if (plate.spot) {
      bump(spots, plate.spot);
      if (plate.spotName && !spotNames.has(plate.spot)) spotNames.set(plate.spot, plate.spotName);
    }
    bump(meals, plate.meal);
    bump(weekdays, WEEKDAYS[new Date(`${plate.eaten_on}T12:00:00Z`).getUTCDay()]);
    for (const name of new Set(plate.with)) bump(companions, name);
    if (plate.late) lateDays.add(plate.eaten_on);
    if (plate.responses > 0 && (!mostLoved || plate.responses > mostLoved.responses)) {
      mostLoved = { id: plate.id, responses: plate.responses };
    }
  }

  const topSpot = leader(spots);
  const topMeal = leader(meals);
  const topWeekday = leader(weekdays);
  const topCompanion = leader(companions);
  const last = today < period.end ? today : null;
  const daysSoFar = last && last >= period.start ? daysBetween(period.start, last) + 1 : daysBetween(period.start, period.end);

  return {
    plates: inPeriod.length,
    days: days.size,
    daysSoFar: Math.max(0, daysSoFar),
    spots: spots.size,
    newSpots: [...spots.keys()].filter((key) => !earlierSpots.has(key)).length,
    lateNights: lateDays.size,
    topSpot: topSpot && topSpot.count > 1 ? { name: spotNames.get(topSpot.key) ?? 'one spot', count: topSpot.count } : null,
    topMeal: topMeal ? { meal: topMeal.key, count: topMeal.count } : null,
    topWeekday: topWeekday && inPeriod.length >= 3 ? { day: topWeekday.key, count: topWeekday.count } : null,
    topCompanion: topCompanion ? { name: topCompanion.key, count: topCompanion.count } : null,
    mostLoved,
  };
}

/** Every month (or year) you posted in, newest first, with how many plates each has. Empty ones are left out. */
export function postedPeriods(days: string[], kind: RecapKind): { period: RecapPeriod; plates: number }[] {
  const counts = new Map<string, number>();
  for (const day of days) bump(counts, recapPeriod(kind, day).start);
  return [...counts]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([start, plates]) => ({ period: recapPeriod(kind, start), plates }));
}

/** A period's name on a chip: "december", or "dec 2025" once it's not this year's. */
export function shortPeriodLabel(period: RecapPeriod, today: string): string {
  const year = period.start.slice(0, 4);
  if (period.kind === 'year') return year;
  const month = MONTHS[Number(period.start.slice(5, 7)) - 1];
  return year === today.slice(0, 4) ? month : `${month.slice(0, 3)} ${year}`;
}

export type Ranked = { name: string; count: number };

export type FoodPersonality = { title: string; line: string };

/** A year's recap plus what the full-screen wrapped story tells. */
export type YearRecap = Recap & {
  /** Months you posted in, in calendar order. */
  months: Ranked[];
  topSpots: Ranked[];
  topCuisines: Ranked[];
  /** Your most repeated order; null until something was ordered twice. */
  topDish: Ranked | null;
  topCompanions: Ranked[];
  topArtist: Ranked | null;
  topSong: { title: string; artist: string | null; count: number } | null;
  songs: number;
  personality: FoodPersonality | null;
};

const RANKED = 5;

/** The most frequent names, matched without regard to case and shown as first written. Ties go alphabetically. */
function rank(names: (string | null | undefined)[]): Ranked[] {
  const found = new Map<string, Ranked>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const entry = found.get(name.toLowerCase());
    if (entry) entry.count += 1;
    else found.set(name.toLowerCase(), { name, count: 1 });
  }
  return [...found.entries()].sort(([a, x], [b, y]) => y.count - x.count || (a < b ? -1 : 1)).map(([, entry]) => entry);
}

/** Below this many plates, percentages say more about luck than about how someone eats. */
const PERSONALITY_MIN_PLATES = 5;

/** The one-line read on how you ate. The first match wins, so the rarer habits come first. */
function foodPersonality(plates: RecapPlate[], recap: Recap): FoodPersonality | null {
  const total = plates.length;
  if (total < PERSONALITY_MIN_PLATES) return null;
  const share = (test: (plate: RecapPlate) => boolean) => plates.filter(test).length / total;
  const located = plates.filter((p) => p.spot).length;
  if (share((p) => p.late) >= 0.3) return { title: 'the night owl', line: 'the kitchen’s closed. you’re just getting started.' };
  if (share((p) => p.with.length > 0) >= 0.5) return { title: 'the plus one', line: 'food tastes better with company, and you know it.' };
  if (recap.topSpot && recap.topSpot.count >= 4 && recap.topSpot.count / located >= 0.3) {
    return { title: 'the regular', line: 'they start your order when you walk in.' };
  }
  if (recap.newSpots >= 5 && recap.newSpots / located >= 0.6) {
    return { title: 'the explorer', line: 'why go back when there’s somewhere new?' };
  }
  if (share((p) => p.meal === 'breakfast') >= 0.4) return { title: 'the early bird', line: 'first one up, first one fed.' };
  if (share((p) => [0, 6].includes(new Date(`${p.eaten_on}T12:00:00Z`).getUTCDay())) >= 0.5) {
    return { title: 'the weekender', line: 'saturday and sunday are for eating well.' };
  }
  return { title: 'the omnivore', line: 'any meal, any day, any spot. you’re in.' };
}

/** Everything the yearly wrapped shows, from the same plates `buildRecap` takes. */
export function buildYearRecap(plates: RecapPlate[], period: RecapPeriod, earlierSpots: Set<string>, today: string): YearRecap {
  const recap = buildRecap(plates, period, earlierSpots, today);
  const inPeriod = plates.filter((p) => p.eaten_on >= period.start && p.eaten_on < period.end);

  const spots = new Map<string, Ranked>();
  for (const plate of inPeriod) {
    if (!plate.spot) continue;
    const entry = spots.get(plate.spot);
    if (entry) entry.count += 1;
    else spots.set(plate.spot, { name: plate.spotName ?? 'one spot', count: 1 });
  }

  const songs = inPeriod.flatMap((p) => (p.song?.title.trim() ? [p.song] : []));
  const songKey = (song: { title: string; artist: string | null }) => `${song.title.trim()}\n${song.artist?.trim() ?? ''}`;
  const topSong = rank(songs.map(songKey))[0];
  const [songTitle, songArtist] = topSong ? topSong.name.split('\n') : [];
  const topDish = rank(inPeriod.map((p) => p.dish))[0];

  return {
    ...recap,
    months: postedPeriods(inPeriod.map((p) => p.eaten_on), 'month')
      .reverse()
      .map((month) => ({ name: MONTHS[Number(month.period.start.slice(5, 7)) - 1], count: month.plates })),
    topSpots: [...spots.entries()]
      .sort(([a, x], [b, y]) => y.count - x.count || (a < b ? -1 : 1))
      .slice(0, RANKED)
      .map(([, spot]) => spot),
    topCuisines: rank(inPeriod.map((p) => (p.cuisine === 'other' ? null : p.cuisine))).slice(0, RANKED),
    topDish: topDish && topDish.count > 1 ? topDish : null,
    topCompanions: rank(inPeriod.flatMap((p) => [...new Set(p.with)])).slice(0, RANKED),
    topArtist: rank(songs.map((song) => song.artist))[0] ?? null,
    topSong: topSong ? { title: songTitle, artist: songArtist || null, count: topSong.count } : null,
    songs: songs.length,
    personality: foodPersonality(inPeriod, recap),
  };
}

export type StorySlide =
  | 'cover'
  | 'plates'
  | 'months'
  | 'meal'
  | 'spots'
  | 'taste'
  | 'people'
  | 'music'
  | 'loved'
  | 'photos'
  | 'personality'
  | 'card';

/** Fewest photos worth a wall of their own. */
export const WALL_MIN = 4;

/** The story's slides, in order. A slide with nothing to say is left out rather than shown empty. */
export function storySlides(year: YearRecap, photos: { loved: boolean; wall: number }): StorySlide[] {
  const slides: [StorySlide, boolean][] = [
    ['cover', true],
    ['plates', true],
    ['months', year.months.length > 1],
    ['meal', !!year.topMeal && year.plates >= 3],
    ['spots', year.topSpots.length > 0],
    ['taste', year.topCuisines.length > 0 || !!year.topDish],
    ['people', year.topCompanions.length > 0],
    ['music', !!year.topSong],
    ['loved', !!year.mostLoved && photos.loved],
    ['photos', photos.wall >= WALL_MIN],
    ['personality', !!year.personality],
    ['card', true],
  ];
  return slides.flatMap(([slide, shown]) => (shown ? [slide] : []));
}

/** Up to `count` items spread evenly from first to last, so a wall of photos covers the whole year. */
export function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count < 2) return items.slice(0, count);
  return Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]);
}
