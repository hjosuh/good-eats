/** The poster's local calendar date (YYYY-MM-DD); posts are grouped by the day they were eaten. */
export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Milliseconds until the calendar day changes on this phone. */
export function msUntilTomorrow(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late';

/** `hour` is the clock hour a back-dated plate is filed under; `starts` is when that meal begins. */
export const MEAL_SLOTS: { slot: MealSlot; label: string; hour: number; starts: number }[] = [
  { slot: 'breakfast', label: 'breakfast', hour: 8, starts: 4 },
  { slot: 'lunch', label: 'lunch', hour: 12, starts: 11 },
  { slot: 'snack', label: 'snack', hour: 16, starts: 15 },
  { slot: 'dinner', label: 'dinner', hour: 19, starts: 17 },
  { slot: 'late', label: 'late night', hour: 23, starts: 0 },
];

const MEAL_NAMES: Record<MealSlot, string> = {
  breakfast: 'breakfast',
  lunch: 'lunch',
  snack: 'snack',
  dinner: 'dinner',
  late: 'late night grubby',
};

export function mealOfHour(h: number): MealSlot {
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 15) return 'lunch';
  if (h >= 15 && h < 17) return 'snack';
  if (h >= 17 && h < 22) return 'dinner';
  return 'late';
}

export function mealLabel(at: Date | string = new Date()) {
  return MEAL_NAMES[mealOfHour((typeof at === 'string' ? new Date(at) : at).getHours())];
}

/** The meal a plate was eaten at: the poster's own clock hour, else when it was uploaded. */
export function plateMeal(post: { local_hour?: number | null; created_at: string }) {
  const h = post.local_hour;
  return typeof h === 'number' && Number.isInteger(h) && h >= 0 && h <= 23
    ? MEAL_NAMES[mealOfHour(h)]
    : mealLabel(post.created_at);
}

export const EARLIEST_DAY = '2020-01-01';

/** A real calendar day between EARLIEST_DAY and today (inclusive), else null. */
export function validDay(value: unknown, today = localDate()): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const real = new Date(y, m - 1, d, 12);
  if (real.getFullYear() !== y || real.getMonth() !== m - 1 || real.getDate() !== d) return null;
  return value >= EARLIEST_DAY && value <= today ? value : null;
}

export function addDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days, 12));
}

export function dayLabel(date: string, today = localDate(), locales: Intl.LocalesArgument = []) {
  if (date === today) return 'today';
  if (date === addDays(today, -1)) return 'yesterday';
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return new Date(`${date}T12:00:00`)
    .toLocaleDateString(
      locales,
      sameYear
        ? { weekday: 'long', month: 'short', day: 'numeric' }
        : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }
    )
    .toLowerCase();
}

/** A compact day name for pills: today, yesterday, or the date (with the year when it isn't this year's). */
export function shortDay(date: string, today = localDate(), locales: Intl.LocalesArgument = []) {
  if (date === today) return 'today';
  if (date === addDays(today, -1)) return 'yesterday';
  return new Date(`${date}T12:00:00`)
    .toLocaleDateString(
      locales,
      date.slice(0, 4) === today.slice(0, 4)
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', day: 'numeric', year: 'numeric' }
    )
    .toLowerCase();
}

/** Whether a meal can be logged on a day: any meal on a past day, only meals that have begun today. */
export function mealAvailable(slot: MealSlot, day: string | null, now = new Date()) {
  if (day && day < localDate(now)) return true;
  const entry = MEAL_SLOTS.find((m) => m.slot === slot);
  return !!entry && now.getHours() >= entry.starts;
}

/**
 * Where a new plate belongs. A null day or meal follows the clock at the moment of posting; anything
 * else is a late log, filed under a representative hour so it lands in the chosen calendar slot.
 */
export function filePlate(day: string | null, slot: MealSlot | null, now = new Date()) {
  const today = localDate(now);
  const currentHour = now.getHours();
  const eatenOn = day ?? today;
  const chosen = slot ?? mealOfHour(currentHour);
  const backdated = eatenOn !== today || chosen !== mealOfHour(currentHour);
  const hour = backdated ? (MEAL_SLOTS.find((m) => m.slot === chosen)?.hour ?? currentHour) : currentHour;
  return { eatenOn, hour, backdated };
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function clockTime(at: Date | string) {
  return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
}

/** A bare YYYY-MM-DD is a calendar day, not an instant: read it at local noon so no time zone shifts it. */
export function shortDate(at: Date | string) {
  const date = typeof at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(at) ? new Date(`${at}T12:00:00`) : new Date(at);
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' }).toLowerCase();
}
