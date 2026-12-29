/** What a spot is, in a glance: "🍕 pizza", "☕ café". */
export type SpotKind = { emoji: string; label: string };

type Rule = {
  emoji: string;
  label: string;
  /** Which of the cuisines people can pick this is (lib/scores CUISINES). */
  cuisine: string;
  match: RegExp;
  /** Too loose to trust in a name ("chili's grill & bar"). */
  tagsOnly?: boolean;
};

/**
 * Well-known names first, since "heytea gelato lab+" is a boba shop; then most specific first, so "lanna thai
 * café" is thai and "cafe rio mexican grill" is mexican.
 *
 * The database labels spots with the same rules (`private.cuisine_rules`), so after a change here add a
 * migration with the new list. tests/cuisines.test.mjs fails until the two match.
 */
export const RULES: Rule[] = [
  { emoji: '🧋', label: 'boba', cuisine: 'boba', match: /\b(heytea|kung fu tea|gong cha|sharetea|tiger sugar|coco fresh|chatime|yi fang|molly tea|chagee|ding tea|vivi bubble tea|happy lemon|teazzi|feng cha|presotea|moge tee|mixue|xing fu tang|machi machi|boba guys|wushiland)\b/ },
  { emoji: '🍔', label: 'fast food', cuisine: 'fast food', match: /\b(mcdonalds|burger king|wendys|arbys|jack in the box|carls jr|hardees|white castle|sonic drive in)\b/ },
  { emoji: '🍔', label: 'burgers', cuisine: 'burgers', match: /\b(shake shack|five guys|in n out|whataburger|smashburger)\b/ },
  { emoji: '🍗', label: 'chicken', cuisine: 'chicken', match: /\b(kfc|popeyes|chick fil a|raising canes|wingstop|zaxbys|daves hot chicken)\b/ },
  { emoji: '🌮', label: 'mexican', cuisine: 'mexican', match: /\b(chipotle|qdoba|taco bell|del taco)\b/ },
  { emoji: '🍕', label: 'pizza', cuisine: 'pizza', match: /\b(dominos|papa johns|papa ginos|little caesars)\b/ },
  { emoji: '🥪', label: 'sandwiches', cuisine: 'sandwiches', match: /^subway$|\b(jimmy johns|jersey mikes|potbelly|quiznos|firehouse subs)\b/ },
  { emoji: '🥡', label: 'chinese', cuisine: 'chinese', match: /\b(panda express|pf changs|nan xiang)\b/ },
  { emoji: '🥟', label: 'dumplings', cuisine: 'dumplings', match: /\b(din tai fung)\b/ },
  { emoji: '🍲', label: 'hot pot', cuisine: 'hot pot', match: /\b(haidilao)\b/ },
  { emoji: '🍲', label: 'korean', cuisine: 'korean', match: /\b(bonchon|bb q chicken)\b/ },
  { emoji: '🍱', label: 'japanese', cuisine: 'japanese', match: /\b(gyu kaku|marugame)\b/ },
  { emoji: '🍛', label: 'filipino', cuisine: 'filipino', match: /\b(jollibee)\b/ },
  { emoji: '🍛', label: 'thai', cuisine: 'thai', match: /\b(fish cheeks)\b/ },
  { emoji: '🥙', label: 'middle eastern', cuisine: 'middle eastern', match: /\b(halal guys)\b/ },
  { emoji: '🥞', label: 'breakfast', cuisine: 'breakfast', match: /\b(ihop|waffle house)\b/ },
  { emoji: '🍳', label: 'diner', cuisine: 'diner', match: /\b(dennys)\b/ },
  { emoji: '🍝', label: 'italian', cuisine: 'italian', match: /\b(olive garden)\b/ },
  { emoji: '🥩', label: 'steakhouse', cuisine: 'steakhouse', match: /\b(texas roadhouse|outback|longhorn)\b/ },
  { emoji: '🥗', label: 'salads', cuisine: 'salads', match: /\b(sweetgreen)\b/ },
  { emoji: '🍦', label: 'ice cream', cuisine: 'ice cream', match: /\b(baskin robbins|dairy queen|ben jerrys|orange leaf|menchies|pinkberry)\b/ },
  { emoji: '🍩', label: 'donuts', cuisine: 'donuts', match: /\b(krispy kreme)\b/ },
  { emoji: '🍰', label: 'dessert', cuisine: 'dessert', match: /\b(crumbl|insomnia cookies)\b/ },
  { emoji: '🥐', label: 'bakery', cuisine: 'bakery', match: /\b(auntie annes|paris baguette|tous les jours|85c|panera)\b/ },
  { emoji: '☕', label: 'café', cuisine: 'cafe', match: /\b(starbucks|dunkin|peets|tim hortons|blue bottle)\b/ },
  { emoji: '🍣', label: 'japanese · sushi', cuisine: 'sushi', match: /\b(sushi|omakase)\b/ },
  { emoji: '🍜', label: 'japanese · ramen', cuisine: 'ramen', match: /\b(ramen)\b/ },
  { emoji: '🍲', label: 'korean', cuisine: 'korean', match: /\b(korean|bibimbap|kbbq)\b/ },
  { emoji: '🍜', label: 'vietnamese', cuisine: 'vietnamese', match: /\b(vietnamese|vietnam|pho|banh mi)\b/ },
  { emoji: '🍕', label: 'pizza', cuisine: 'pizza', match: /\b(pizza|pizzeria|pizzas)\b/ },
  { emoji: '🍲', label: 'hot pot', cuisine: 'hot pot', match: /\b(hot ?pot|shabu|malatang|mala tang)\b/ },
  { emoji: '🥡', label: 'taiwanese', cuisine: 'taiwanese', match: /\b(taiwanese|taiwan)\b/ },
  { emoji: '🥟', label: 'nepalese', cuisine: 'nepalese', match: /\b(nepal|nepali|nepalese|himalayan?|tibetan|momos?)\b/ },
  { emoji: '🥟', label: 'dumplings', cuisine: 'dumplings', match: /\b(dumplings?|dim sum|bao|xiao ?long ?bao)\b/ },
  { emoji: '🥡', label: 'chinese', cuisine: 'chinese', match: /\b(chinese|china|szechuan|sichuan|hunan|cantonese|shanghai|xian|wok)\b/ },
  { emoji: '🍛', label: 'thai', cuisine: 'thai', match: /\b(thai)\b/ },
  { emoji: '🍛', label: 'lao', cuisine: 'lao', match: /\b(lao|laotian)\b/ },
  { emoji: '🍛', label: 'cambodian', cuisine: 'cambodian', match: /\b(cambodian|khmer)\b/ },
  { emoji: '🍛', label: 'burmese', cuisine: 'burmese', match: /\b(burmese|burma)\b/ },
  { emoji: '🍛', label: 'filipino', cuisine: 'filipino', match: /\b(filipino|lechon|lumpia)\b/ },
  { emoji: '🍛', label: 'indonesian', cuisine: 'indonesian', match: /\b(indonesian|padang)\b/ },
  { emoji: '🍛', label: 'malaysian', cuisine: 'malaysian', match: /\b(malaysian?|singaporean|laksa)\b/ },
  { emoji: '🥘', label: 'peruvian', cuisine: 'peruvian', match: /\b(peruvian|ceviche)\b/ },
  { emoji: '🥩', label: 'brazilian', cuisine: 'brazilian', match: /\b(brazilian|churrascaria|rodizio)\b/ },
  { emoji: '🥪', label: 'cuban', cuisine: 'cuban', match: /\b(cuban|cubano|havana)\b/ },
  { emoji: '🌶️', label: 'caribbean', cuisine: 'caribbean', match: /\b(caribbean|jamaican|jerk|haitian|trinidadian|dominican|puerto rican)\b/ },
  { emoji: '🌮', label: 'mexican', cuisine: 'mexican', match: /\b(mexican|tex mex|tacos?|taqueria|burritos?|cantina|quesadillas?|birria)\b/ },
  { emoji: '🫓', label: 'latin american', cuisine: 'latin american', match: /\b(latin|latin american|salvadoran|pupusas?|pupuseria|colombian|venezuelan|argentinian|empanadas?|arepas?)\b/ },
  { emoji: '🍔', label: 'burgers', cuisine: 'burgers', match: /\b(burgers?)\b/ },
  { emoji: '🌭', label: 'hot dogs', cuisine: 'fast food', match: /\b(hot ?dogs?)\b/ },
  { emoji: '🍛', label: 'pakistani', cuisine: 'pakistani', match: /\b(pakistani|nihari)\b/ },
  { emoji: '🍛', label: 'indian', cuisine: 'indian', match: /\b(indian|india|curry|tandoori?|tandoor|masala|biryani|dosa)\b/ },
  { emoji: '🍱', label: 'japanese', cuisine: 'japanese', match: /\b(japanese|izakaya|teriyaki|hibachi|yakitori|udon|soba|tonkatsu)\b/ },
  { emoji: '🐟', label: 'poke', cuisine: 'poke', match: /\b(poke)\b/ },
  { emoji: '🌺', label: 'hawaiian', cuisine: 'hawaiian', match: /\b(hawaiian)\b/ },
  { emoji: '🍖', label: 'bbq', cuisine: 'bbq', match: /\b(bbq|barbecue|barbeque|smokehouse)\b/ },
  { emoji: '🍲', label: 'southern', cuisine: 'southern', match: /\b(soul food|southern|cajun|creole)\b/ },
  { emoji: '🥩', label: 'steakhouse', cuisine: 'steakhouse', match: /\b(steak\w*|chophouse)\b/ },
  { emoji: '🦞', label: 'seafood', cuisine: 'seafood', match: /\b(seafood|oysters?|lobsters?|clams?|crabs?|fish|raw bar)\b/ },
  { emoji: '🍗', label: 'chicken', cuisine: 'chicken', match: /\b(chicken|wings?|rotisserie)\b/ },
  { emoji: '🥯', label: 'bagels', cuisine: 'bagels', match: /\b(bagels?)\b/ },
  { emoji: '🥪', label: 'sandwiches', cuisine: 'sandwiches', match: /\b(sandwich(es)?|subs?|deli|delicatessen|hoagies?|grinders?)\b/ },
  { emoji: '🍩', label: 'donuts', cuisine: 'donuts', match: /\b(donuts?|doughnuts?)\b/ },
  { emoji: '🧋', label: 'boba', cuisine: 'boba', match: /\b(boba|bubble tea|milk tea)\b/ },
  { emoji: '🍦', label: 'ice cream', cuisine: 'ice cream', match: /\b(ice cream|creamery|gelato|gelateria|frozen yogurt|froyo)\b/ },
  { emoji: '🍳', label: 'diner', cuisine: 'diner', match: /\b(diner)\b/ },
  { emoji: '🥞', label: 'breakfast', cuisine: 'breakfast', match: /\b(breakfast|brunch|pancakes?|waffles?|crepes?)\b/ },
  { emoji: '🥙', label: 'greek', cuisine: 'greek', match: /\b(greek|gyros?|souvlaki)\b/ },
  { emoji: '🥙', label: 'turkish', cuisine: 'turkish', match: /\b(turkish|doner)\b/ },
  { emoji: '🥙', label: 'middle eastern', cuisine: 'middle eastern', match: /\b(middle eastern|lebanese|falafel|kebabs?|kabobs?|shawarma|persian|israeli|halal food)\b/ },
  { emoji: '🥙', label: 'mediterranean', cuisine: 'mediterranean', match: /\b(mediterranean)\b/ },
  { emoji: '🥘', label: 'spanish', cuisine: 'spanish', match: /\b(spanish|tapas|paella)\b/ },
  { emoji: '🥘', label: 'portuguese', cuisine: 'portuguese', match: /\b(portuguese)\b/ },
  { emoji: '🍲', label: 'ethiopian', cuisine: 'ethiopian', match: /\b(ethiopian|eritrean)\b/ },
  { emoji: '🍲', label: 'african', cuisine: 'african', match: /\b(african|moroccan|nigerian|senegalese|jollof)\b/ },
  { emoji: '🥨', label: 'german', cuisine: 'german', match: /\b(german|bavarian|schnitzel|bratwurst)\b/ },
  { emoji: '🥟', label: 'eastern european', cuisine: 'eastern european', match: /\b(polish|pierogi|russian|ukrainian|georgian)\b/ },
  { emoji: '🥧', label: 'british', cuisine: 'british', match: /\b(british)\b/ },
  { emoji: '🥗', label: 'vegan', cuisine: 'vegan', match: /\b(vegan|vegetarian|plant based)\b/ },
  { emoji: '🥗', label: 'salads', cuisine: 'salads', match: /\b(salads?)\b/ },
  { emoji: '🥤', label: 'juice', cuisine: 'juice', match: /\b(juice|juicery|juices|smoothies?|acai)\b/ },
  { emoji: '🍝', label: 'italian', cuisine: 'italian', match: /\b(italian|trattoria|osteria|ristorante|pasta)\b/ },
  { emoji: '🥖', label: 'french', cuisine: 'french', match: /\b(french|brasserie)\b/ },
  { emoji: '🥢', label: 'asian', cuisine: 'asian', match: /\b(asian|pan asian)\b/ },
  { emoji: '🍜', label: 'noodles', cuisine: 'noodles', match: /\b(noodles?)\b/ },
  { emoji: '🥐', label: 'bakery', cuisine: 'bakery', match: /\b(bakery|bakehouse|bakeshop|patisserie|boulangerie|bread|pastry|pretzels?)\b/ },
  { emoji: '🍰', label: 'dessert', cuisine: 'dessert', match: /\b(desserts?|cakes?|cupcakes?|cookies?|sweets|chocolate|chocolatier)\b/ },
  { emoji: '☕', label: 'café', cuisine: 'cafe', match: /\b(coffee|cafe|espresso|roasters?|tea house|teahouse|tea|matcha)\b/ },
  { emoji: '🍔', label: 'american', cuisine: 'american', match: /\b(american)\b/ },
  { emoji: '🍔', label: 'fast food', cuisine: 'fast food', match: /\b(fast food)\b/ },
  { emoji: '🍺', label: 'brewery', cuisine: 'bar', match: /\b(brewing|brewery|brewpub|taproom|beer|biergarten)\b/, tagsOnly: true },
  { emoji: '🍺', label: 'pub', cuisine: 'bar', match: /\b(pub|tavern|ale ?house)\b/, tagsOnly: true },
  { emoji: '🍷', label: 'wine bar', cuisine: 'bar', match: /\b(wine|winery|vineyard)\b/, tagsOnly: true },
  { emoji: '🍸', label: 'bar', cuisine: 'bar', match: /\b(sports bar|cocktail bar|wine bar)\b/ },
  { emoji: '🍸', label: 'bar', cuisine: 'bar', match: /\b(bar|cocktails?|lounge|nightlife|distillery)\b/, tagsOnly: true },
];

/** How many of the rules are well-known names. */
export const BRANDS = 25;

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
    .replace(/['’.]/g, '')
    .replace(/[\s_;/&+-]+/g, ' ')
    .trim();
}

function ruleFor(value: string | null | undefined, inName = false): Rule | null {
  if (!value) return null;
  const words = plain(value);
  return RULES.find((rule) => (!inName || !rule.tagsOnly) && rule.match.test(words)) ?? null;
}

/**
 * What a spot is: the cuisine Good Eats has for it, else a well-known name, else what the map says it serves,
 * else what its name gives away ("joe's pizza"), else the map's broad kind of place (restaurant, café, bar).
 */
export function spotKind(spot: {
  name: string;
  /** The cuisine saved for the spot: what reviewers picked, else the database's own guess. */
  cuisine?: string | null;
  /** OpenStreetMap's cuisine tags ("pizza", "coffee_shop"), most specific first. */
  cuisines?: string[] | null;
  /** Apple Maps' category ("MKPOICategoryCafe") or OpenStreetMap's amenity ("fast_food"). */
  category?: string | null;
}): SpotKind {
  if (spot.cuisine && spot.cuisine !== 'other') {
    const rule = RULES.find((r) => r.cuisine === spot.cuisine);
    // Several kinds can share a cuisine (a pub is a "bar"), so only the exact one brings its own label.
    const exact = RULES.find((r) => r.cuisine === spot.cuisine && r.label.split(' · ').pop() === r.cuisine);
    return { emoji: (exact ?? rule)?.emoji ?? SOMEWHERE_TO_EAT.emoji, label: exact?.label ?? spot.cuisine };
  }
  const brand = RULES.slice(0, BRANDS).find((rule) => rule.match.test(plain(spot.name)));
  if (brand) return { emoji: brand.emoji, label: brand.label };
  for (const tag of spot.cuisines ?? []) {
    const rule = ruleFor(tag);
    if (rule) return { emoji: rule.emoji, label: rule.label };
  }
  const named = ruleFor(spot.name, true);
  if (named) return { emoji: named.emoji, label: named.label };
  const category = (spot.category ?? '').replace(/^MKPOICategory/, '').toLowerCase();
  return CATEGORIES[category] ?? SOMEWHERE_TO_EAT;
}
