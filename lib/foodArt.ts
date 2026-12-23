// Which drawing stands for a cuisine, an order or a meal. No imports, so `node --test` can load this file directly.

export type FoodArt =
  | 'burger' | 'coffee' | 'croissant' | 'curry' | 'donut' | 'dumplings' | 'eggs' | 'fish'
  | 'kebab' | 'korean' | 'pasta' | 'pho' | 'pizza' | 'ramen' | 'salad' | 'sushi' | 'taco';

const BY_KIND: Record<string, FoodArt> = {
  american: 'burger', asian: 'dumplings', bagels: 'croissant', bakery: 'croissant', bbq: 'kebab', boba: 'coffee',
  breakfast: 'eggs', burgers: 'burger', cafe: 'coffee', café: 'coffee', chicken: 'kebab', chinese: 'dumplings',
  dessert: 'donut', diner: 'eggs', donuts: 'donut', dumplings: 'dumplings', 'fast food': 'burger', french: 'croissant',
  greek: 'salad', 'hot dogs': 'burger', 'ice cream': 'donut', indian: 'curry', italian: 'pasta', japanese: 'sushi',
  juice: 'salad', korean: 'korean', mediterranean: 'salad', mexican: 'taco', 'middle eastern': 'kebab', pizza: 'pizza',
  poke: 'sushi', ramen: 'ramen', salads: 'salad', sandwiches: 'burger', seafood: 'fish', steakhouse: 'kebab',
  sushi: 'sushi', thai: 'curry', vegan: 'salad', vietnamese: 'pho',
};

const BY_MEAL: Record<string, FoodArt> = {
  breakfast: 'eggs', lunch: 'burger', snack: 'donut', dinner: 'pasta', 'late night grubby': 'pizza',
};

/** The drawing for a cuisine or a kind of food (a `spotKind` label), else a bowl of noodles. */
export function foodArt(kind: string | null | undefined): FoodArt {
  return BY_KIND[kind ?? ''] ?? 'ramen';
}

export function mealArt(meal: string): FoodArt {
  return BY_MEAL[meal] ?? 'pasta';
}
