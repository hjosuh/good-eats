/** What a spot is good for. Picked on a review (up to 5); a spot shows its most picked. Keep in step with the
 * `place_reviews_vibes_check` constraint in Supabase. */
export const VIBES = [
  { value: 'date_night', label: 'date night', emoji: '🕯️' },
  { value: 'groups', label: 'good for groups', emoji: '👯' },
  { value: 'cozy', label: 'cozy', emoji: '🛋️' },
  { value: 'outdoor', label: 'outdoor seating', emoji: '🌤️' },
  { value: 'quick_bite', label: 'quick bite', emoji: '⚡' },
  { value: 'good_value', label: 'good value', emoji: '💸' },
  { value: 'cocktails', label: 'great drinks', emoji: '🍸' },
  { value: 'coffee_work', label: 'laptop friendly', emoji: '💻' },
  { value: 'kid_friendly', label: 'kid friendly', emoji: '🧸' },
  { value: 'vegetarian', label: 'vegetarian friendly', emoji: '🥦' },
  { value: 'vegan', label: 'vegan options', emoji: '🌱' },
  { value: 'gluten_free', label: 'gluten-free options', emoji: '🌾' },
  { value: 'halal', label: 'halal', emoji: '🥙' },
  { value: 'kosher', label: 'kosher', emoji: '✡️' },
] as const;

export type Vibe = (typeof VIBES)[number]['value'];

export const MAX_VIBES = 5;

const BY_VALUE = new Map<string, (typeof VIBES)[number]>(VIBES.map((v) => [v.value, v]));

export function isVibe(value: unknown): value is Vibe {
  return typeof value === 'string' && BY_VALUE.has(value);
}

/** "🕯️ date night"; unknown values come back as null so old or bad data never shows. */
export function vibeLabel(value: string): string | null {
  const vibe = BY_VALUE.get(value);
  return vibe ? `${vibe.emoji} ${vibe.label}` : null;
}

/** Adds or removes a vibe, keeping at most MAX_VIBES in the order they were picked. */
export function toggleVibe(picked: readonly string[], value: Vibe): string[] {
  if (picked.includes(value)) return picked.filter((v) => v !== value);
  return picked.length >= MAX_VIBES ? [...picked] : [...picked, value];
}
