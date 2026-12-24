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
  /** What you ordered and the spot's cuisine, when they're known. Only the yearly wrapped uses them. */
  dish?: string | null;
  cuisine?: string | null;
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
  return [...counts].sort(([a], [b]) => (a < b ? 1 : -1)).map(([start, plates]) => ({ period: recapPeriod(kind, start), plates }));
}

/** A period's name on a chip: "december", or "dec 2025" once it's not this year's. */
export function shortPeriodLabel(period: RecapPeriod, today: string): string {
  const year = period.start.slice(0, 4);
  if (period.kind === 'year') return year;
  const month = MONTHS[Number(period.start.slice(5, 7)) - 1];
  return year === today.slice(0, 4) ? month : `${month.slice(0, 3)} ${year}`;
}

export type Ranked = { name: string; count: number };

export type FoodPersonality = {
  title: string;
  line: string;
  /** Three words for them. */
  words: [string, string, string];
  strength: string;
  weakness: string;
  /** Who they should eat with: another personality's title. */
  match: string;
  profile: PersonalityProfile;
};

/** What someone like this tends to be like away from the table too. */
export type PersonalityProfile = {
  about: string;
  /** Four traits, each with what it looks like. Kept to about 45 letters, so each is one line on a small phone. */
  traits: [name: string, note: string][];
  friend: string;
  /** What they could work on. */
  growth: string;
};

/** One sliding scale of how someone eats. `value` runs from 0 (all `left`) to 1 (all `right`). */
export type FoodTrait = { left: string; right: string; value: number };

/** A year's recap plus what the full-screen wrapped story tells. */
export type YearRecap = Recap & {
  /** Months you posted in, in calendar order. */
  months: Ranked[];
  topSpots: (Ranked & { key: string })[];
  topCuisines: Ranked[];
  /** Your most repeated order; null until something was ordered twice. */
  topDish: Ranked | null;
  topCompanions: Ranked[];
  /** The meals you'd have to choose between when guessing your top one, in the order of the day. */
  mealChoices: string[];
  personality: FoodPersonality | null;
  traits: FoodTrait[];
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

const PERSONALITIES = {
  owl: {
    title: 'the night owl',
    line: 'the kitchen’s closed. you’re just getting started.',
    words: ['spontaneous', 'loyal to fries', 'wide awake'],
    strength: 'knows what’s open at 1am',
    weakness: 'breakfast plans',
    match: 'the plus one',
    profile: {
      about: 'you come alive when everyone else winds down. no plan, no rush, and the best talks always start after midnight.',
      traits: [
        ['spontaneous', '“now?” is all the notice you need.'],
        ['independent', 'you keep your own hours, happily.'],
        ['candid', 'you say the real thing once it’s late.'],
        ['imaginative', 'your best ideas skip business hours.'],
      ],
      friend: 'picks up at 2am',
      growth: 'letting things wait',
    },
  },
  plusOne: {
    title: 'the plus one',
    line: 'food tastes better with company, and you know it.',
    words: ['warm', 'generous', 'always in'],
    strength: 'gets everyone to the table',
    weakness: 'a table for one',
    match: 'the explorer',
    profile: {
      about: 'people are the point. you read a room fast, remember the little things, and make anyone feel like they were expected.',
      traits: [
        ['warm', 'strangers don’t stay strangers for long.'],
        ['thoughtful', 'you know who hates cilantro.'],
        ['expressive', 'your stories need both hands.'],
        ['loyal', 'you show up, and you’re on the way.'],
      ],
      friend: 'starts the group chat',
      growth: 'saying what you want',
    },
  },
  regular: {
    title: 'the regular',
    line: 'they start your order when you walk in.',
    words: ['loyal', 'decisive', 'easy to please'],
    strength: 'never needs the menu',
    weakness: 'trying the new place',
    match: 'the early bird',
    profile: {
      about: 'you know what you like, and you don’t need to prove it. people relax around you because you mean what you say.',
      traits: [
        ['grounded', 'trends come and go. you stay put.'],
        ['dependable', 'if you said seven, it’s seven.'],
        ['observant', 'you notice when one thing is off.'],
        ['devoted', 'few favorites, held for years.'],
      ],
      friend: 'never cancels on you',
      growth: 'saying yes sooner',
    },
  },
  explorer: {
    title: 'the explorer',
    line: 'why go back when there’s somewhere new?',
    words: ['curious', 'fearless', 'well mapped'],
    strength: 'finds it before the line does',
    weakness: 'picking a favorite',
    match: 'the omnivore',
    profile: {
      about: 'you learn by going first. routine makes you restless, and a wrong turn is just a story you haven’t told yet.',
      traits: [
        ['curious', 'you ask one more question than most.'],
        ['bold', 'not knowing is the fun part.'],
        ['adaptable', 'plan b was going to be better anyway.'],
        ['optimistic', 'you expect the next one to be great.'],
      ],
      friend: 'knows just the place',
      growth: 'staying a while',
    },
  },
  earlyBird: {
    title: 'the early bird',
    line: 'first one up, first one fed.',
    words: ['bright', 'steady', 'coffee first'],
    strength: 'beats the brunch line',
    weakness: 'a 9pm reservation',
    match: 'the regular',
    profile: {
      about: 'you like a clear head and a head start. while others hit snooze, you’ve already made the day a little easier.',
      traits: [
        ['disciplined', 'you do it now so later is free.'],
        ['calm', 'you keep the quiet part for yourself.'],
        ['practical', 'the simple plan is usually yours.'],
        ['hopeful', 'every morning is a clean plate.'],
      ],
      friend: 'gets everyone there',
      growth: 'leaving a day open',
    },
  },
  weekender: {
    title: 'the weekender',
    line: 'saturday and sunday are for eating well.',
    words: ['patient', 'unhurried', 'ready to feast'],
    strength: 'makes brunch an event',
    weakness: 'tuesday’s lunch',
    match: 'the plus one',
    profile: {
      about: 'you work hard, then you really stop. good things deserve time, and you would rather do one thing well than five in a hurry.',
      traits: [
        ['patient', 'you’ll wait an hour if it’s worth it.'],
        ['balanced', 'you know when to close the laptop.'],
        ['generous', 'you order for the whole table.'],
        ['sentimental', 'small traditions mean a lot to you.'],
      ],
      friend: 'makes it an occasion',
      growth: 'enjoying a tuesday',
    },
  },
  omnivore: {
    title: 'the omnivore',
    line: 'any meal, any day. you’re in.',
    words: ['open', 'easygoing', 'always hungry'],
    strength: 'happy with any menu',
    weakness: 'choosing just one thing',
    match: 'the explorer',
    profile: {
      about: 'you’re hard to label, and you like it that way. you meet people and plans where they are and find something good in both.',
      traits: [
        ['open-minded', 'you try it first, then decide.'],
        ['easygoing', '“anywhere’s fine,” and you mean it.'],
        ['versatile', 'at home in a diner or a dining room.'],
        ['fair', 'you hear every side, and try each one.'],
      ],
      friend: 'gets on with everybody',
      growth: 'picking a side',
    },
  },
} satisfies Record<string, FoodPersonality>;

/** Below this many plates, percentages say more about luck than about how someone eats. */
const PERSONALITY_MIN_PLATES = 5;

/** The one-line read on how you ate. The first match wins, so the rarer habits come first. */
function foodPersonality(plates: RecapPlate[], recap: Recap): FoodPersonality | null {
  const total = plates.length;
  if (total < PERSONALITY_MIN_PLATES) return null;
  const share = (test: (plate: RecapPlate) => boolean) => plates.filter(test).length / total;
  const located = plates.filter((p) => p.spot).length;
  if (share((p) => p.late) >= 0.3) return PERSONALITIES.owl;
  if (share((p) => p.with.length > 0) >= 0.5) return PERSONALITIES.plusOne;
  if (recap.topSpot && recap.topSpot.count >= 4 && recap.topSpot.count / located >= 0.3) return PERSONALITIES.regular;
  if (recap.newSpots >= 5 && recap.newSpots / located >= 0.6) return PERSONALITIES.explorer;
  if (share((p) => p.meal === 'breakfast') >= 0.4) return PERSONALITIES.earlyBird;
  if (share(onWeekend) >= 0.5) return PERSONALITIES.weekender;
  return PERSONALITIES.omnivore;
}

function onWeekend(plate: RecapPlate) {
  return [0, 6].includes(new Date(`${plate.eaten_on}T12:00:00Z`).getUTCDay());
}

/** How late in the day each meal sits, for the early-to-late scale. */
const LATENESS: Record<string, number> = { breakfast: 0, lunch: 0.35, snack: 0.5, dinner: 0.7 };

/** Where someone falls between each pair of habits. A pair is left out when their plates can't say. */
function foodTraits(plates: RecapPlate[]): FoodTrait[] {
  const total = plates.length;
  if (total < PERSONALITY_MIN_PLATES) return [];
  const mean = (score: (plate: RecapPlate) => number) => plates.reduce((sum, plate) => sum + score(plate), 0) / total;
  const located = plates.flatMap((p) => p.spot ?? []);
  const traits: FoodTrait[] = [];
  if (located.length >= 3) {
    // One spot every time is all the way left; a different spot every time is all the way right.
    const value = (new Set(located).size - 1) / (located.length - 1);
    traits.push({ left: 'loyal', right: 'adventurous', value });
  }
  traits.push({ left: 'solo', right: 'social', value: mean((p) => (p.with.length ? 1 : 0)) });
  traits.push({ left: 'early', right: 'late', value: mean((p) => (p.late ? 1 : (LATENESS[p.meal] ?? 0.5))) });
  // Two days in seven are the weekend, so eating the same every day lands in the middle.
  const weekend = mean((p) => (onWeekend(p) ? 1 : 0));
  const even = 2 / 7;
  traits.push({
    left: 'weekday',
    right: 'weekend',
    value: weekend <= even ? (weekend / even) * 0.5 : 0.5 + ((weekend - even) / (1 - even)) * 0.5,
  });
  return traits;
}

/** The side of a scale someone leans to, and how far, as "72% social". */
export function traitLean(trait: FoodTrait): { side: string; percent: number } {
  const percent = Math.round(trait.value * 100);
  return percent >= 50 ? { side: trait.right, percent } : { side: trait.left, percent: 100 - percent };
}

const DAY_OF_MEALS = ['breakfast', 'lunch', 'snack', 'dinner', 'late night grubby'];

/** Four meals to guess between: the top one is always there, and the least eaten of the others is dropped. */
function mealChoices(plates: RecapPlate[], top: string | undefined): string[] {
  const count = (meal: string) => plates.filter((p) => p.meal === meal).length;
  const others = DAY_OF_MEALS.filter((meal) => meal !== top).sort((a, b) => count(b) - count(a));
  const kept = new Set([top, ...others.slice(0, 3)]);
  return DAY_OF_MEALS.filter((meal) => kept.has(meal));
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

  const topDish = rank(inPeriod.map((p) => p.dish))[0];

  return {
    ...recap,
    months: postedPeriods(
      inPeriod.map((p) => p.eaten_on),
      'month'
    )
      .reverse()
      .map((month) => ({ name: MONTHS[Number(month.period.start.slice(5, 7)) - 1], count: month.plates })),
    topSpots: [...spots.entries()]
      .sort(([a, x], [b, y]) => y.count - x.count || (a < b ? -1 : 1))
      .slice(0, RANKED)
      .map(([key, spot]) => ({ ...spot, key })),
    topCuisines: rank(inPeriod.map((p) => (p.cuisine === 'other' ? null : p.cuisine))).slice(0, RANKED),
    topDish: topDish && topDish.count > 1 ? topDish : null,
    topCompanions: rank(inPeriod.flatMap((p) => [...new Set(p.with)])).slice(0, RANKED),
    mealChoices: mealChoices(inPeriod, recap.topMeal?.meal),
    personality: foodPersonality(inPeriod, recap),
    traits: foodTraits(inPeriod),
  };
}

export type StorySlide =
  'cover' | 'plates' | 'months' | 'meal' | 'spots' | 'taste' | 'people' | 'loved' | 'photos' | 'personality' | 'traits' | 'profile' | 'card';

/** Fewest photos worth a stack of their own. */
export const STACK_MIN = 3;

/** The story's slides, in order. A slide with nothing to say is left out rather than shown empty. */
export function storySlides(year: YearRecap, photos: { loved: boolean; stack: number }): StorySlide[] {
  const slides: [StorySlide, boolean][] = [
    ['cover', true],
    ['plates', true],
    ['months', year.months.length > 1],
    ['meal', !!year.topMeal && year.plates >= 3],
    ['spots', year.topSpots.length > 0],
    ['taste', year.topCuisines.length > 0 || !!year.topDish],
    ['people', year.topCompanions.length > 0],
    ['loved', !!year.mostLoved && photos.loved],
    ['photos', photos.stack >= STACK_MIN],
    ['personality', !!year.personality],
    ['traits', !!year.personality && year.traits.length > 0],
    ['profile', !!year.personality],
    ['card', true],
  ];
  return slides.flatMap(([slide, shown]) => (shown ? [slide] : []));
}

/** Up to `count` items spread evenly from first to last, so a few photos cover the whole year. */
export function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count < 2) return items.slice(0, count);
  return Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]);
}

/**
 * Picks the latest item that fits, preferring one that hasn't been picked yet, so a story shows as many different
 * photos as there are and only repeats when it has to.
 */
export function freshPicker<T>(items: T[]) {
  const used = new Set<T>();
  return (fits: (item: T) => boolean): T | undefined => {
    const picked = items.findLast((item) => fits(item) && !used.has(item)) ?? items.findLast(fits);
    if (picked !== undefined) used.add(picked);
    return picked;
  };
}
