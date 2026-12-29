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

/** A month's weeks as a calendar lays them out, Sunday first. Days outside the month are null. */
export function monthWeeks(period: RecapPeriod): (number | null)[][] {
  const first = new Date(`${period.start}T12:00:00Z`).getUTCDay();
  const last = daysBetween(period.start, period.end);
  return Array.from({ length: Math.ceil((first + last) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - first + 1;
      return day >= 1 && day <= last ? day : null;
    })
  );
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

/** How someone like this is wired, told through how they eat. */
export type PersonalityProfile = {
  about: string;
  /** Four traits, each with the habit it shows up in. */
  traits: [name: string, note: string][];
  /** The best and the worst of eating with them, both fondly. Short enough for one line on most phones. */
  greenFlag: string;
  redFlag: string;
};

/** What a profile can point to. Something is null when there isn't enough of it to say. */
type Habits = {
  plates: number;
  late: number;
  shared: number;
  weekend: number;
  breakfast: number;
  spots: number;
  newSpots: number;
  /** Plates at the spot they went back to most; 1 when they never went back. */
  most: number;
  /** Names are left out when they're too long to sit in a sentence. */
  spot: Ranked | null;
  order: Ranked | null;
  foodie: Ranked | null;
  foodies: number;
  cuisines: number;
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
    profile: (h) => ({
      about: `${h.late} of your ${h.plates} plates were late ones. you come alive when everyone else winds down, and that’s when you’re most yourself.`,
      traits: [
        ['spontaneous', 'a late plate is rarely a plan. you say yes first and find out what’s still open second.'],
        ['independent', 'you eat when you’re hungry, not when the clock says to. other people’s hours are a suggestion.'],
        [
          'decisive',
          h.order
            ? `you had ${h.order.name} ${h.order.count} times. you don’t study a menu, you already know.`
            : 'you don’t study a menu at that hour. you know what you want, and it comes with fries.',
        ],
        [
          'candid',
          h.foodie
            ? `${h.foodie.count} plates with ${h.foodie.name}. the later it gets, the more honest the table.`
            : 'the real talk starts around the last few fries. you’d trade any brunch for that hour.',
        ],
      ],
      greenFlag: 'always down for 1am fries',
      redFlag: '“one more stop” was four stops ago',
    }),
  },
  plusOne: {
    title: 'the plus one',
    line: 'food tastes better with company, and you know it.',
    words: ['warm', 'generous', 'always in'],
    strength: 'gets everyone to the table',
    weakness: 'a table for one',
    match: 'the explorer',
    profile: (h) => ({
      about: `${h.shared} of your ${h.plates} plates were shared. the food is the excuse and the people are the point, so you order for the table and stay late.`,
      traits: [
        [
          'warm',
          h.foodies > 1
            ? `you ate with ${h.foodies} different foodies, and there’s always room at your table for one more.`
            : 'there’s always room for one more chair. you make people feel like the table was waiting for them.',
        ],
        [
          'loyal',
          h.foodie
            ? `${h.foodie.count} plates with ${h.foodie.name}. once someone’s your person, they don’t eat alone.`
            : 'once someone’s your person, you save them a seat and the last dumpling.',
        ],
        ['thoughtful', 'you remember who can’t do spicy and who wants the corner piece. nobody has to ask.'],
        [
          'agreeable',
          h.cuisines > 2
            ? `${h.cuisines} cuisines in one year. you go where the table wants to go, and you’re happy if they are.`
            : 'you go where the table wants to go, and you’re happy if they are.',
        ],
      ],
      greenFlag: 'already saved you a seat',
      redFlag: 'a table for two is now for seven',
    }),
  },
  regular: {
    title: 'the regular',
    line: 'they start your order when you walk in.',
    words: ['loyal', 'decisive', 'easy to please'],
    strength: 'never needs the menu',
    weakness: 'trying the new place',
    match: 'the early bird',
    profile: (h) => ({
      about: h.spot
        ? `${h.spot.count} plates at ${h.spot.name}. you found your place and kept it. you’d take one table that knows you over ten that don’t.`
        : `one spot got ${h.most} of your ${h.plates} plates. you’d take one table that knows you over ten that don’t.`,
      traits: [
        [
          'devoted',
          h.order
            ? `you had ${h.order.name} ${h.order.count} times and it never got old. you love things longer than most people do.`
            : 'you don’t get bored of a good thing. you love a dish longer than most people do.',
        ],
        ['grounded', 'the hyped opening can wait. you don’t stand in a line when your table’s already good.'],
        ['observant', 'you’d notice a new cook by the second bite. small changes don’t get past you.'],
        ['dependable', 'when you pick the place, it’s good. people trust you because you don’t gamble with dinner.'],
      ],
      greenFlag: 'knows your order by heart, too',
      redFlag: 'has only read one page of the menu',
    }),
  },
  explorer: {
    title: 'the explorer',
    line: 'why go back when there’s somewhere new?',
    words: ['curious', 'fearless', 'well mapped'],
    strength: 'finds it before the line does',
    weakness: 'picking a favorite',
    match: 'the omnivore',
    profile: (h) => ({
      about: `${h.newSpots} of your ${h.spots} spots were new to you. routine makes you restless, so you learn a city by eating it, one first visit at a time.`,
      traits: [
        [
          'curious',
          h.cuisines > 2
            ? `${h.cuisines} cuisines in one year. you order the thing you can’t pronounce, then ask how it’s made.`
            : 'you order the thing you can’t pronounce, then ask how it’s made.',
        ],
        ['bold', 'you’ll walk in with no reviews and no plan. a strange menu is an invitation, not a warning.'],
        ['adaptable', 'kitchen closed? hour-long wait? you shrug, and the place next door becomes the story.'],
        [
          'optimistic',
          h.most <= 2
            ? `no spot got you more than ${h.most === 1 ? 'once' : 'twice'}. you liked them fine. you just think the next one could be even better.`
            : 'a great meal never settles it. you’re sure the next place could be even better.',
        ],
      ],
      greenFlag: '“trust me,” and it’s actually good',
      redFlag: '“we’ve been there” counts as a no',
    }),
  },
  earlyBird: {
    title: 'the early bird',
    line: 'first one up, first one fed.',
    words: ['bright', 'steady', 'coffee first'],
    strength: 'beats the brunch line',
    weakness: 'a 9pm reservation',
    match: 'the regular',
    profile: (h) => ({
      about: `${h.breakfast} of your ${h.plates} plates were breakfast. you like a clear head, a quiet table and first pick of the pastries, before the day gets loud.`,
      traits: [
        ['disciplined', 'you’re up and fed while others hit snooze. you do the good thing first, so it’s done.'],
        ['calm', 'morning tables are quiet and so are you. you’d trade a loud dinner for that first coffee.'],
        [
          'practical',
          h.spot && h.spot.count > 2
            ? `${h.spot.count} plates at ${h.spot.name}. it works, so you don’t fix it.`
            : 'you know what a good morning tastes like, and you don’t overcomplicate it.',
        ],
        ['hopeful', 'every morning is a clean plate. whatever yesterday was, eggs make it better.'],
      ],
      greenFlag: 'shows up with a coffee for you',
      redFlag: 'texts you at 7am. on a sunday.',
    }),
  },
  weekender: {
    title: 'the weekender',
    line: 'saturday and sunday are for eating well.',
    words: ['patient', 'unhurried', 'ready to feast'],
    strength: 'makes brunch an event',
    weakness: 'tuesday’s lunch',
    match: 'the plus one',
    profile: (h) => ({
      about: `${h.weekend} of your ${h.plates} plates landed on a weekend. you save your appetite, then you really use it: long tables, second rounds, no rush.`,
      traits: [
        ['patient', 'you’ll wait an hour for a good table and call it part of the meal. rushing is for weekdays.'],
        ['balanced', 'weekday food is fuel and weekend food is the reward. you know which one you’re having.'],
        [
          'generous',
          h.foodie
            ? `${h.foodie.count} plates with ${h.foodie.name}. you order for the whole table, then fight for the check.`
            : 'you order like the whole table’s hungry, and you never count who had what.',
        ],
        [
          'sentimental',
          h.spot && h.spot.count > 2
            ? `${h.spot.count} plates at ${h.spot.name}. twice is a habit, but more than that is a tradition.`
            : 'do something twice and it’s a tradition. you’ll remember who sat where.',
        ],
      ],
      greenFlag: 'turns brunch into a whole day',
      redFlag: 'a “quick bite” takes three hours',
    }),
  },
  omnivore: {
    title: 'the omnivore',
    line: 'any meal, any day. you’re in.',
    words: ['open', 'easygoing', 'always hungry'],
    strength: 'happy with any menu',
    weakness: 'choosing just one thing',
    match: 'the explorer',
    profile: (h) => ({
      about: `we looked for one habit in your ${h.plates} plates and you wouldn’t pick. any hour, any menu, any company: you meet food where it is and find the good in it.`,
      traits: [
        [
          'open-minded',
          h.cuisines > 2
            ? `${h.cuisines} cuisines in one year. you try it first and decide later.`
            : 'you try it first and decide later. “i don’t like that” is a last resort.',
        ],
        ['easygoing', '“anywhere’s fine” is usually a trap. from you it’s the truth, and everyone’s relieved.'],
        [
          'versatile',
          h.spots > 2
            ? `${h.spots} spots, and you fit in at every one: paper plates, white tablecloths, the hood of a car.`
            : 'paper plates, white tablecloths, the hood of a car. you’re comfortable at all of them.',
        ],
        ['fair', 'you taste everyone’s order before you pick a favorite. then you pick three.'],
      ],
      greenFlag: 'eats anything, judges nothing',
      redFlag: 'will finish your plate. guard it.',
    }),
  },
} satisfies Record<string, Omit<FoodPersonality, 'profile'> & { profile: (habits: Habits) => PersonalityProfile }>;

/** Below this many plates, percentages say more about luck than about how someone eats. */
const PERSONALITY_MIN_PLATES = 5;

/** The longest name that still reads well inside a sentence. */
const NAME_MAX = 24;

function habitsOf(plates: RecapPlate[], recap: Recap): Habits {
  const count = (test: (plate: RecapPlate) => boolean) => plates.filter(test).length;
  const foodies = rank(plates.flatMap((p) => [...new Set(p.with)]));
  /** Worth naming once it has happened twice. */
  const named = (top: Ranked | null | undefined) =>
    top && top.count > 1 && top.name.length <= NAME_MAX ? { name: top.name.toLowerCase(), count: top.count } : null;
  // The recap stands in "one spot" for a name it doesn't have.
  const spotNamed = plates.some((p) => p.spotName && p.spotName === recap.topSpot?.name);
  return {
    plates: plates.length,
    late: count((p) => p.late),
    shared: count((p) => p.with.length > 0),
    weekend: count(onWeekend),
    breakfast: count((p) => p.meal === 'breakfast'),
    spots: recap.spots,
    newSpots: recap.newSpots,
    most: recap.topSpot?.count ?? 1,
    spot: spotNamed ? named(recap.topSpot) : null,
    order: named(rank(plates.map((p) => p.dish))[0]),
    foodie: named(foodies[0]),
    foodies: foodies.length,
    cuisines: rank(plates.map((p) => (p.cuisine === 'other' ? null : p.cuisine))).length,
  };
}

/** The one-line read on how you ate, and what it says about you. */
function foodPersonality(plates: RecapPlate[], recap: Recap): FoodPersonality | null {
  if (plates.length < PERSONALITY_MIN_PLATES) return null;
  const habits = habitsOf(plates, recap);
  const { profile, ...rest } = PERSONALITIES[strongestHabit(plates, habits)];
  return { ...rest, profile: profile(habits) };
}

/** The first match wins, so the rarer habits come first. */
function strongestHabit(plates: RecapPlate[], habits: Habits): keyof typeof PERSONALITIES {
  const total = plates.length;
  const located = plates.filter((p) => p.spot).length;
  if (habits.late / total >= 0.3) return 'owl';
  if (habits.shared / total >= 0.5) return 'plusOne';
  if (habits.most >= 4 && habits.most / located >= 0.3) return 'regular';
  if (habits.newSpots >= 5 && habits.newSpots / located >= 0.6) return 'explorer';
  if (habits.breakfast / total >= 0.4) return 'earlyBird';
  if (habits.weekend / total >= 0.5) return 'weekender';
  return 'omnivore';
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
  'cover' | 'plates' | 'months' | 'meal' | 'spots' | 'world' | 'taste' | 'people' | 'plans' | 'loved' | 'photos' | 'personality' | 'traits' | 'profile' | 'card';

/** Fewest photos worth a stack of their own. */
export const STACK_MIN = 3;

/** A plan that ended with you marked as having come. */
export type RecapPlan = {
  /** You made it. */
  mine: boolean;
  /** Everyone else who came. */
  with: { id: string; name: string; avatar: string | null }[];
  plusOnes: number;
};

export type PlansRecap = {
  count: number;
  mine: number;
  plusOnes: number;
  /** Who came to the most of them. Counted by account, since two foodies can share a name. */
  crew: (Ranked & { id: string; avatar: string | null })[];
};

/** What the yearly wrapped says about your plans. */
export function buildPlansRecap(plans: RecapPlan[]): PlansRecap {
  const crew = new Map<string, PlansRecap['crew'][number]>();
  for (const person of plans.flatMap((plan) => plan.with)) {
    const entry = crew.get(person.id);
    if (entry) entry.count += 1;
    else crew.set(person.id, { ...person, count: 1 });
  }
  return {
    count: plans.length,
    mine: plans.filter((plan) => plan.mine).length,
    plusOnes: plans.reduce((sum, plan) => sum + plan.plusOnes, 0),
    crew: [...crew.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, RANKED),
  };
}

/** The story's slides, in order. A slide with nothing to say is left out rather than shown empty. */
export function storySlides(year: YearRecap, extras: { loved: boolean; stack: number; plans: number; stops: number }): StorySlide[] {
  const slides: [StorySlide, boolean][] = [
    ['cover', true],
    ['plates', true],
    ['months', year.months.length > 1],
    ['meal', !!year.topMeal && year.plates >= 3],
    ['spots', year.topSpots.length > 0],
    ['world', extras.stops > 0],
    ['taste', year.topCuisines.length > 0 || !!year.topDish],
    ['people', year.topCompanions.length > 0],
    ['plans', extras.plans > 0],
    ['loved', !!year.mostLoved && extras.loved],
    ['photos', extras.stack >= STACK_MIN],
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
