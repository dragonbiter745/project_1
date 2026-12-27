import { MEAL_KEYS, type MealKey, type MenuItem } from '@foodcourt/shared';
import { normalize } from './searchMenu';

/** What the words around the dish name mean: a price, a meal, something to leave out, or an allergy. */
export interface SearchIntent {
  /** What is left to look for by name; empty when the query was only a filter. */
  text: string;
  maxPaise: number | null;
  meal: MealKey | null;
  cheapFirst: boolean;
  /** Words a dish must not mention ("no egg"). */
  without: string[];
  /** The diner asked for something only the kitchen can promise (allergy, sugar free, Jain). */
  askCounter: boolean;
}

const PRICE = /\b(?:under|below|less than|upto|up to|within|max)\s+(?:rs|inr|rupees)?\s*(\d{1,4})\b(?:\s*(?:rs|rupees))?/;
const WITHOUT = /\b(?:no|without|minus)\s+([a-z]{3,})(?:\s+(?:and|or)\s+(?:no\s+)?([a-z]{3,}))?/g;
const FREE = /\b([a-z]{3,})\s+(?:free|allergy|allergic|intolerant)\b/g;
const ALLERGY = /\b(?:allerg[a-z]*|intoleran[a-z]*|jain|vegan|celiac|coeliac|diabetic)\b/g;
const CHEAP = /\b(?:cheap|cheapest|budget|low price)\b/;

/** Other names the same ingredient has on a menu. */
const ALSO: Record<string, string[]> = {
  egg: ['egg', 'eggs', 'anda', 'omelette', 'omelet', 'bhurji'],
  nut: ['nut', 'nuts', 'peanut', 'peanuts', 'cashew', 'kaju', 'almond', 'badam', 'pista', 'nutella', 'walnut'],
  peanut: ['peanut', 'peanuts'],
  dairy: ['milk', 'butter', 'ghee', 'cheese', 'paneer', 'curd', 'dahi', 'cream', 'lassi', 'buttermilk'],
  milk: ['milk', 'buttermilk'],
  onion: ['onion', 'onions'],
  mushroom: ['mushroom', 'mushrooms'],
};
const single = (w: string) => (w === 'eggs' ? 'egg' : w === 'nuts' ? 'nut' : w === 'peanuts' ? 'peanut' : w === 'onions' ? 'onion' : w === 'mushrooms' ? 'mushroom' : w === 'lactose' ? 'dairy' : w);

export function readIntent(query: string): SearchIntent {
  // "₹50" reads as "50"; "non-veg" is a kind of food, not "no veg".
  let text = normalize(query.replace(/₹/g, ' '));
  const intent: SearchIntent = { text, maxPaise: null, meal: null, cheapFirst: false, without: [], askCounter: false };

  const price = PRICE.exec(text);
  if (price) {
    intent.maxPaise = Number(price[1]) * 100;
    text = text.replace(PRICE, ' ');
  }
  if (CHEAP.test(text)) {
    intent.cheapFirst = true;
    text = text.replace(CHEAP, ' ');
  }
  const leaveOut = (word: string | undefined) => {
    if (word) intent.without.push(...(ALSO[single(word)] ?? [word]));
  };
  text = text.replace(WITHOUT, (_m, a: string, b?: string) => {
    leaveOut(a);
    leaveOut(b);
    return ' ';
  });
  text = text.replace(FREE, (_m, a: string) => {
    leaveOut(a);
    intent.askCounter = true;
    return ' ';
  });
  if (ALLERGY.test(text)) {
    intent.askCounter = true;
    text = text.replace(ALLERGY, ' ');
  }
  text = text.replace(/\s+/g, ' ').trim();
  // A meal on its own ("lunch") lists that meal; "snacks" inside a longer query stays a word to match.
  const meal = MEAL_KEYS.find((m) => m === text || `${m}s` === text || m === `${text}s`);
  if (meal) {
    intent.meal = meal;
    text = '';
  }
  if (text === 'food' || text === 'dishes' || text === 'items' || text === 'something') text = '';
  intent.text = text;
  return intent;
}

/** True when the query was about more than a dish name. */
export const hasFilter = (i: SearchIntent): boolean => i.maxPaise !== null || i.meal !== null || i.cheapFirst || i.without.length > 0 || i.askCounter;

/** Price and "without" checks for one dish. The name and description are all the menu knows about what is in it. */
export function passesIntent(i: SearchIntent, item: Pick<MenuItem, 'name' | 'desc' | 'pricePaise'>): boolean {
  if (i.maxPaise !== null && item.pricePaise > i.maxPaise) return false;
  if (i.without.length === 0) return true;
  const words = new Set(normalize(`${item.name} ${item.desc ?? ''}`).split(' '));
  return !i.without.some((w) => words.has(w));
}
