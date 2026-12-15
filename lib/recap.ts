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

/** The period before (-1) or after (1) this one. */
export function shiftPeriod(period: RecapPeriod, step: -1 | 1): RecapPeriod {
  if (step === 1) return recapPeriod(period.kind, period.end);
  const year = Number(period.start.slice(0, 4));
  const month = Number(period.start.slice(5, 7));
  if (period.kind === 'year') return recapPeriod('year', `${year - 1}-01-01`);
  return recapPeriod('month', month === 1 ? `${year - 1}-12-01` : `${year}-${pad(month - 1)}-01`);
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
