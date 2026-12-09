/** What a spot is, in a glance: "🍕 pizza", "☕ café". */
export type SpotKind = { emoji: string; label: string };

type Rule = {
  emoji: string;
  label: string;
  match: RegExp;
  /** Too loose to trust in a name ("chili's grill & bar"). */ tagsOnly?: boolean;
};

/** Most specific first, so "lanna thai café" is thai and "cafe rio mexican grill" is mexican. */
const RULES: Rule[] = [
  { emoji: '🍣', label: 'sushi', match: /\b(sushi|omakase)\b/ },
  { emoji: '🍜', label: 'ramen', match: /\bramen\b/ },
  { emoji: '🍜', label: 'vietnamese', match: /\b(vietnamese|pho|banh mi)\b/ },
  { emoji: '🍕', label: 'pizza', match: /\b(pizza|pizzeria|pizzas)\b/ },
  { emoji: '🥟', label: 'dumplings', match: /\b(dumplings?|dim sum|bao)\b/ },
  { emoji: '🥡', label: 'chinese', match: /\b(chinese|china|szechuan|sichuan|hunan|cantonese|wok)\b/ },
  { emoji: '🍛', label: 'thai', match: /\bthai\b/ },
  { emoji: '🌮', label: 'mexican', match: /\b(mexican|tex mex|tacos?|taqueria|burritos?|cantina)\b/ },
  { emoji: '🍔', label: 'burgers', match: /\bburgers?\b/ },
  { emoji: '🌭', label: 'hot dogs', match: /\bhot ?dogs?\b/ },
  { emoji: '🍛', label: 'indian', match: /\b(indian|curry|tandoori?|masala|biryani)\b/ },
  { emoji: '🍲', label: 'korean', match: /\b(korean|bibimbap)\b/ },
  { emoji: '🍱', label: 'japanese', match: /\b(japanese|izakaya|teriyaki|hibachi)\b/ },
  { emoji: '🐟', label: 'poke', match: /\bpoke\b/ },
  { emoji: '🍖', label: 'bbq', match: /\b(bbq|barbecue|barbeque|smokehouse)\b/ },
  { emoji: '🥩', label: 'steakhouse', match: /\b(steak\w*|chophouse)\b/ },
  { emoji: '🦞', label: 'seafood', match: /\b(seafood|oysters?|lobsters?|clams?|crabs?|fish|raw bar)\b/ },
  { emoji: '🍗', label: 'chicken', match: /\b(chicken|wings?|rotisserie)\b/ },
  { emoji: '🥪', label: 'sandwiches', match: /\b(sandwich(es)?|subs?|deli|hoagies?|grinders?)\b/ },
  { emoji: '🥯', label: 'bagels', match: /\bbagels?\b/ },
  { emoji: '🍩', label: 'donuts', match: /\b(donuts?|doughnuts?)\b/ },
  { emoji: '🍦', label: 'ice cream', match: /\b(ice cream|creamery|gelato|frozen yogurt|froyo)\b/ },
  { emoji: '🧋', label: 'boba', match: /\b(boba|bubble tea|milk tea)\b/ },
  { emoji: '🍳', label: 'diner', match: /\bdiner\b/ },
  { emoji: '🥞', label: 'breakfast', match: /\b(breakfast|brunch|pancakes?|waffles?|crepes?)\b/ },
  {
    emoji: '🥙',
    label: 'mediterranean',
    match: /\b(mediterranean|greek|gyros?|falafel|kebabs?|shawarma|middle eastern|lebanese|turkish)\b/,
  },
  { emoji: '🥗', label: 'vegan', match: /\b(vegan|vegetarian|plant based)\b/ },
  { emoji: '🥗', label: 'salads', match: /\bsalads?\b/ },
  { emoji: '🥤', label: 'juice', match: /\b(juice|smoothies?)\b/ },
  { emoji: '🍝', label: 'italian', match: /\b(italian|trattoria|osteria|pasta)\b/ },
  { emoji: '🥖', label: 'french', match: /\b(french|bistro|brasserie)\b/ },
  { emoji: '🥢', label: 'asian', match: /\b(asian|pan asian)\b/ },
  { emoji: '🥐', label: 'bakery', match: /\b(bakery|bakehouse|patisserie|boulangerie|bread|pastry)\b/ },
  { emoji: '🍰', label: 'dessert', match: /\b(desserts?|cakes?|cupcakes?|cookies?|sweets|chocolate)\b/ },
  { emoji: '☕', label: 'café', match: /\b(coffee|cafe|espresso|roasters?|tea house|teahouse)\b/ },
  { emoji: '🍔', label: 'american', match: /\bamerican\b/ },
  { emoji: '🍺', label: 'brewery', match: /\b(brewing|brewery|brewpub|taproom|beer)\b/, tagsOnly: true },
  { emoji: '🍺', label: 'pub', match: /\b(pub|tavern|ale ?house)\b/, tagsOnly: true },
  { emoji: '🍷', label: 'wine bar', match: /\b(wine|winery|vineyard)\b/, tagsOnly: true },
  { emoji: '🍸', label: 'bar', match: /\b(bar|cocktails?|lounge)\b/, tagsOnly: true },
];

/** Apple Maps categories (without "MKPOICategory") and OpenStreetMap amenities: what kind of place, broadly. */
const CATEGORIES: Record<string, SpotKind> = {
  restaurant: { emoji: '🍴', label: 'restaurant' },
  cafe: { emoji: '☕', label: 'café' },
  bakery: { emoji: '🥐', label: 'bakery' },
  brewery: { emoji: '🍺', label: 'brewery' },
  winery: { emoji: '🍷', label: 'winery' },
  distillery: { emoji: '🥃', label: 'distillery' },
  nightlife: { emoji: '🍸', label: 'bar' },
  fast_food: { emoji: '🍔', label: 'fast food' },
  bar: { emoji: '🍸', label: 'bar' },
  pub: { emoji: '🍺', label: 'pub' },
  food_court: { emoji: '🍱', label: 'food court' },
  ice_cream: { emoji: '🍦', label: 'ice cream' },
  biergarten: { emoji: '🍺', label: 'beer garden' },
};

const SOMEWHERE_TO_EAT: SpotKind = { emoji: '🍴', label: 'restaurant' };

function plain(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_;/&+-]+/g, ' ')
    .replace(/['’]/g, '');
}

function ruleFor(value: string | null | undefined, inName = false): Rule | null {
  if (!value) return null;
  const words = plain(value);
  return RULES.find((rule) => (!inName || !rule.tagsOnly) && rule.match.test(words)) ?? null;
}

/**
 * What a spot is: the cuisine someone rated it as, else what the map says it serves, else what its name
 * gives away ("joe's pizza"), else the map's broad kind of place (restaurant, café, bar).
 */
export function spotKind(spot: {
  name: string;
  /** The cuisine people picked when rating it (lib/scores CUISINES). */
  cuisine?: string | null;
  /** OpenStreetMap's cuisine tags ("pizza", "coffee_shop"), most specific first. */
  cuisines?: string[] | null;
  /** Apple Maps' category ("MKPOICategoryCafe") or OpenStreetMap's amenity ("fast_food"). */
  category?: string | null;
}): SpotKind {
  if (spot.cuisine && spot.cuisine !== 'other') {
    const rule = ruleFor(spot.cuisine);
    return { emoji: rule?.emoji ?? SOMEWHERE_TO_EAT.emoji, label: spot.cuisine };
  }
  for (const tag of spot.cuisines ?? []) {
    const rule = ruleFor(tag);
    if (rule) return { emoji: rule.emoji, label: rule.label };
  }
  const named = ruleFor(spot.name, true);
  if (named) return { emoji: named.emoji, label: named.label };
  const category = (spot.category ?? '').replace(/^MKPOICategory/, '').toLowerCase();
  return CATEGORIES[category] ?? SOMEWHERE_TO_EAT;
}
