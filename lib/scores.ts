// Pure helpers for recs: scores, prices, cuisines, map boxes and push routes. No React Native imports, so the
// node test runner can load this file directly.

export const SCORE_MIN = 1;
export const SCORE_MAX = 5;
export const SCORE_STEP = 0.1;
/** Where a fresh rating starts before anyone moves the slider. */
export const SCORE_START = 4;

export const REVIEW_MIN_PHOTOS = 2;
export const REVIEW_MAX_PHOTOS = 6;
export const REVIEW_MAX_DISHES = 5;
export const DISH_MAX = 40;

/**
 * Every cuisine a spot can be, in the groups the picker shows. The database's `cuisine` domain holds the same
 * values, and its `private.is_origin` the first group (tests/cuisines.test.mjs keeps them in step).
 */
export const CUISINE_GROUPS = [
  {
    title: 'from around the world',
    cuisines: [
      'african',
      'american',
      'asian',
      'brazilian',
      'british',
      'burmese',
      'cambodian',
      'caribbean',
      'chinese',
      'cuban',
      'eastern european',
      'ethiopian',
      'filipino',
      'french',
      'german',
      'greek',
      'hawaiian',
      'indian',
      'indonesian',
      'italian',
      'japanese',
      'korean',
      'lao',
      'latin american',
      'malaysian',
      'mediterranean',
      'mexican',
      'middle eastern',
      'nepalese',
      'pakistani',
      'peruvian',
      'portuguese',
      'spanish',
      'taiwanese',
      'thai',
      'turkish',
      'vietnamese',
    ],
  },
  {
    title: 'what you’re craving',
    cuisines: [
      'bbq',
      'breakfast',
      'burgers',
      'chicken',
      'diner',
      'dumplings',
      'fast food',
      'hot pot',
      'noodles',
      'pizza',
      'poke',
      'ramen',
      'salads',
      'sandwiches',
      'seafood',
      'southern',
      'steakhouse',
      'sushi',
      'vegan',
    ],
  },
  {
    title: 'drinks & sweets',
    cuisines: ['bagels', 'bakery', 'bar', 'boba', 'cafe', 'dessert', 'donuts', 'ice cream', 'juice'],
  },
] as const;

export type Cuisine = (typeof CUISINE_GROUPS)[number]['cuisines'][number] | 'other';

export const CUISINES: readonly Cuisine[] = [...CUISINE_GROUPS.flatMap((group): readonly Cuisine[] => group.cuisines), 'other'];

/** Dishes that say less than people expect on their own: a ramen shop should also say it's japanese. */
const SAID_IN_FULL: Partial<Record<Cuisine, string>> = {
  ramen: 'japanese · ramen',
  sushi: 'japanese · sushi',
};

export function isCuisine(value: unknown): value is Cuisine {
  return typeof value === 'string' && (CUISINES as readonly string[]).includes(value);
}

/** How a cuisine reads next to a spot's name; nothing for "other", which tells nobody anything. */
export function cuisineLabel(cuisine: unknown): string | null {
  return isCuisine(cuisine) && cuisine !== 'other' ? (SAID_IN_FULL[cuisine] ?? cuisine) : null;
}

/** Postgres numerics can arrive as numbers or strings; anything else is "no score". */
export function toScore(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** Rounds to one decimal and keeps it between 1.0 and 5.0. */
export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return SCORE_MIN;
  const rounded = Math.round(value * 10) / 10;
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, rounded));
}

export function stepScore(score: number, steps: number): number {
  return clampScore(score + steps * SCORE_STEP);
}

/** "4.2", always one decimal; a dash when there's no score yet. */
export function formatScore(value: unknown): string {
  const n = toScore(value);
  return n === null ? '–' : (Math.round(n * 10) / 10).toFixed(1);
}

export type ScoreTier = 'must go' | 'great' | 'good' | 'meh' | 'skip';

export function scoreTier(value: number): ScoreTier {
  if (value >= 4.5) return 'must go';
  if (value >= 4) return 'great';
  if (value >= 3) return 'good';
  if (value >= 2) return 'meh';
  return 'skip';
}

/** A slider position (0 at the left edge, `width` at the right) as a score. */
export function scoreAt(x: number, width: number): number {
  if (!(width > 0)) return SCORE_START;
  const t = Math.min(1, Math.max(0, x / width));
  return clampScore(SCORE_MIN + t * (SCORE_MAX - SCORE_MIN));
}

/** Where a score sits on a slider `width` wide. */
export function offsetOf(score: number, width: number): number {
  return ((clampScore(score) - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * Math.max(0, width);
}

export function priceLabel(price: unknown): string {
  return typeof price === 'number' && price >= 1 && price <= 4 ? '$'.repeat(price) : '';
}

/** "japanese · $$", skipping whatever isn't known. */
export function placeTags(cuisine: unknown, price: unknown): string {
  return [cuisineLabel(cuisine), priceLabel(price) || null].filter(Boolean).join(' · ');
}

/** How close two people's ratings run, in words. `match` is 0–100. */
export function matchLabel(match: number): string {
  if (match >= 90) return 'taste twin';
  if (match >= 80) return 'great taste match';
  if (match >= 65) return 'similar taste';
  if (match >= 50) return 'some overlap';
  return 'different tastes';
}

/** "foodies with maya and 2 more" for a suggested person; empty when you share no foodies. */
export function mutualLabel(count: number, names: readonly (string | null | undefined)[]): string {
  const total = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const shown = names
    .map((n) => (n ?? '').trim().toLowerCase())
    .filter(Boolean)
    .slice(0, Math.min(2, total));
  if (!total) return '';
  if (!shown.length) return total === 1 ? '1 mutual foodie' : `${total} mutual foodies`;
  if (total === 1) return `foodies with ${shown[0]}`;
  if (total === 2 && shown.length === 2) return `foodies with ${shown[0]} and ${shown[1]}`;
  return `foodies with ${shown[0]} and ${total - 1} more`;
}

/** Why someone you share no foodies with is suggested: "1 review", "4 reviews". */
export function reviewsLabel(count: number): string {
  return count === 1 ? '1 review' : `${count} reviews`;
}

/** Adds a dish to a review's list: lower case, trimmed, no repeats, at most five. */
export function addDish(dishes: string[], raw: string): string[] {
  const dish = raw.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, DISH_MAX);
  if (!dish || dishes.includes(dish) || dishes.length >= REVIEW_MAX_DISHES) return dishes;
  return [...dishes, dish];
}

export type Box = { south: number; west: number; north: number; east: number };

/**
 * The map box around a center. `span` is degrees across the taller side, like the map reports it. Longitudes wrap,
 * so a box over the Pacific has west > east, which `explore_places` understands.
 */
export function boxAround(center: { lat: number; lng: number }, latSpan: number, lngSpan = latSpan): Box {
  const half = Math.min(Math.abs(latSpan), 180) / 2;
  const halfLng = Math.abs(lngSpan) / 2;
  const south = Math.max(-90, center.lat - half);
  const north = Math.min(90, center.lat + half);
  if (halfLng >= 180) return { south, west: -180, north, east: 180 };
  return { south, west: wrapLng(center.lng - halfLng), north, east: wrapLng(center.lng + halfLng) };
}

function wrapLng(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATIC_ROUTES: Record<string, string> = {
  '/': '/(tabs)',
  '/friends': '/(tabs)',
  '/capture': '/capture',
  '/manage': '/(tabs)/manage',
  '/activity': '/activity',
  '/recs': '/(tabs)/recs',
  '/profile': '/(tabs)/profile',
};

/**
 * Where a notification's `url` should take the app, or null for anything unknown. A "just ate" push links
 * home and names the plate in `postId`, so it opens that plate (or what it takes to see it) instead.
 */
export function pushRoute(url: unknown, postId?: unknown): string | null {
  if (typeof url !== 'string') return null;
  if (url === '/' && typeof postId === 'string' && UUID.test(postId)) return `/post/${postId.toLowerCase()}`;
  if (STATIC_ROUTES[url]) return STATIC_ROUTES[url];
  const match = /^\/(place|list|post|foodie|poll|plan)\/([^/?#]+)$/.exec(url);
  return match && UUID.test(match[2]) ? `/${match[1]}/${match[2].toLowerCase()}` : null;
}
