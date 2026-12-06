import { MEAL_KEYS, MEAL_LABELS, isFavourite, mealRank, type MealKey, type MenuCategory, type MenuItem } from '@foodcourt/shared';
import { toneFor, type Tone } from './tones';

/**
 * The tabs under the shop band. Favourites shows the dishes the kitchen marked as student favourites;
 * each meal tab shows the sections the kitchen placed under it in Shop admin (or, if never set, the
 * sections its name suggests; see @foodcourt/shared meals.ts). With no tab picked: everything.
 */
export type TabKey = 'favourites' | MealKey;
export interface Tab {
  key: TabKey;
  label: string;
  tone: Tone;
}

const MEAL_TONE: Record<MealKey, Tone> = {
  breakfast: toneFor('breakfast', 0),
  lunch: toneFor('rice', 0),
  snacks: toneFor('snacks', 0),
  dinner: toneFor('roti', 0),
};

export const TABS: Tab[] = [
  { key: 'favourites', label: "Everyone's Fav", tone: toneFor('waffle', 0) },
  ...MEAL_KEYS.map((key) => ({ key, label: MEAL_LABELS[key], tone: MEAL_TONE[key] })),
];

/** The sections a tab shows: a meal's sections best match first, or every section cut to its favourites. */
export function shelvesForTab<C extends Pick<MenuCategory, 'name' | 'meals'> & { items: MenuItem[] }>(categories: C[], tab: TabKey): C[] {
  if (tab === 'favourites') return categories.map((c) => ({ ...c, items: c.items.filter(isFavourite) })).filter((c) => c.items.length > 0);
  return categories
    .map((c, i) => ({ c, i, r: mealRank(tab, c) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}

/** Most ordered first; dishes with the same score keep the shop's own order. */
export function byPopularity<T extends { id: string }>(items: T[], scores: Record<string, number> | undefined): T[] {
  if (!scores) return items;
  return items
    .map((item, i) => ({ item, i, n: scores[item.id] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.item);
}
