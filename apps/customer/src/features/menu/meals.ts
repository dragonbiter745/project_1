import { toneFor, type Tone } from './tones';

/**
 * The four boxes at the top of the menu. Tapping one shows the sections that suit that meal; with none
 * picked, the menu lists every dish by how much it is ordered. Sections are matched by name, so any
 * shop's menu works untouched; a section can belong to more than one meal (dosa is breakfast and dinner).
 */
export interface Meal {
  key: 'breakfast' | 'lunch' | 'snacks' | 'dinner';
  label: string;
  tone: Tone;
  /** A section whose name matches any of these belongs to the meal; earlier rules list first. */
  rules: RegExp[];
}

export const MEALS: Meal[] = [
  {
    key: 'breakfast',
    label: 'Breakfast',
    tone: toneFor('breakfast', 0),
    rules: [/breakfast|idl[iy]|tiffin|combo/i, /pongal|paddu|upma|poha|khichdi/i, /^(?!.*special).*(dosa|uttap)/i, /beverage|tea|coffee|chai/i],
  },
  {
    key: 'lunch',
    label: 'Lunch',
    tone: toneFor('rice', 0),
    rules: [/rice|biryani|meal|thali|pulao|palav|lunch/i, /roti|poori|puri|parot|paratha|naan|chapat/i],
  },
  {
    key: 'snacks',
    label: 'Snacks',
    tone: toneFor('snacks', 0),
    rules: [/snack|chaat|starter|bite|puff|momo|roll|fries/i, /boba|shake|smoothie|juice|mocktail|cool/i, /waffle|dessert|sweet|cake/i, /beverage|tea|coffee|chai/i],
  },
  {
    key: 'dinner',
    label: 'Dinner',
    tone: toneFor('roti', 0),
    rules: [/dosa|uttap/i, /roti|poori|puri|parot|paratha|naan|chapat/i, /rice|biryani|meal|pulao|palav|thali|dinner/i],
  },
];

/** Which rule a section name matches for this meal, or -1 when it does not belong. */
export const mealRank = (meal: Meal, name: string): number => meal.rules.findIndex((r) => r.test(name));

/** The meal's sections, best match first, keeping the shop's order among equals. */
export function sectionsForMeal<T extends { name: string }>(sections: T[], meal: Meal): T[] {
  return sections
    .map((s, i) => ({ s, i, r: mealRank(meal, s.name) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.s);
}

/** Most ordered first; dishes with the same score keep the shop's own order. */
export function byPopularity<T extends { id: string }>(items: T[], scores: Record<string, number> | undefined): T[] {
  if (!scores) return items;
  return items
    .map((item, i) => ({ item, i, n: scores[item.id] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.item);
}
