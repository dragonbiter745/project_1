import type { MenuCategory, MenuItem } from './types/index';

/**
 * The meal tabs on the diner's menu (Breakfast, Lunch, Snacks, Dinner) and the Favourites tab.
 *
 * A section shows under the meals its shop picked in Shop admin (MenuCategory.meals). A section the shop
 * never set is placed by its name, so a new shop's menu sorts itself: "Idly", "Pongal" are breakfast,
 * "Rice", "Roti" are lunch, "Bobas", "Waffles" are snacks. Dishes the shop marks as a student
 * favourite (tag `favourite`) fill the Favourites tab.
 */
export const MEAL_KEYS = ['breakfast', 'lunch', 'snacks', 'dinner'] as const;
export type MealKey = (typeof MEAL_KEYS)[number];

export const MEAL_LABELS: Record<MealKey, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'Snacks', dinner: 'Dinner' };

export const FAVOURITE_TAG = 'favourite';
export const isFavourite = (item: Pick<MenuItem, 'tags'>): boolean => Boolean(item.tags?.includes(FAVOURITE_TAG));

/** Name rules per meal; a section matching an earlier rule lists before one matching a later rule. */
const RULES: Record<MealKey, RegExp[]> = {
  breakfast: [/breakfast|idl[iy]|tiffin|combo/i, /pongal|paddu|upma|poha|khichdi/i, /^(?!.*special).*(dosa|uttap)/i, /beverage|tea|coffee|chai/i],
  lunch: [/rice|biryani|meal|thali|pulao|palav|lunch/i, /roti|poori|puri|parot|paratha|naan|chapat/i],
  snacks: [/snack|chaat|starter|bite|puff|momo|roll|fries/i, /boba|shake|smoothie|juice|mocktail|cool/i, /waffle|dessert|sweet|cake/i, /beverage|tea|coffee|chai/i],
  dinner: [/dosa|uttap/i, /roti|poori|puri|parot|paratha|naan|chapat/i, /rice|biryani|meal|pulao|palav|thali|dinner/i],
};

/** Where a section sits under a meal: 0 first, -1 when it does not show there. */
export function mealRank(meal: MealKey, category: Pick<MenuCategory, 'name' | 'meals'>): number {
  if (Array.isArray(category.meals)) return category.meals.includes(meal) ? 0 : -1;
  return RULES[meal].findIndex((r) => r.test(category.name));
}

/** The meals a section shows under: the shop's choice, or what its name suggests. */
export const mealsOf = (category: Pick<MenuCategory, 'name' | 'meals'>): MealKey[] => MEAL_KEYS.filter((m) => mealRank(m, category) >= 0);

/** Today's special shows until its "show it until" time passes (and for good when it has none). */
export const isSpecialLive = (special: { until?: number } | undefined | null, now = Date.now()): boolean =>
  Boolean(special) && (special!.until === undefined || now < special!.until);
