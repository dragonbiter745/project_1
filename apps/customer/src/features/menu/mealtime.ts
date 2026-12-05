import { useEffect, useState } from 'react';

/**
 * What the court is eating right now, from the diner's clock. The menu puts the sections that fit the
 * time of day first and the shop band says so: idli and dosa in the morning, rice and roti at lunch,
 * snacks and bobas in the evening. Sections are matched by name, so any shop's menu works untouched.
 */
export interface Mealtime {
  key: 'breakfast' | 'lunch' | 'snacks' | 'dinner';
  /** "Breakfast time" */
  label: string;
  /** Sections whose names match come first, in this rule's order of preference. */
  rules: RegExp[];
}

const BREAKFAST: Mealtime = {
  key: 'breakfast',
  label: 'Breakfast time',
  rules: [/breakfast|idl[iy]|tiffin|combo/i, /pongal|paddu|upma|poha|khichdi/i, /^(?!.*special).*(dosa|uttap)/i, /beverage|tea|coffee|chai/i],
};
const LUNCH: Mealtime = {
  key: 'lunch',
  label: 'Lunch time',
  rules: [/rice|biryani|meal|thali|pulao|palav|lunch/i, /roti|poori|puri|parot|paratha|naan|chapat/i],
};
const SNACKS: Mealtime = {
  key: 'snacks',
  label: 'Snack time',
  rules: [/snack|chaat|starter|bite|puff|momo|roll/i, /boba|shake|smoothie|juice|mocktail|cool/i, /waffle|dessert|sweet|cake/i, /beverage|tea|coffee|chai/i],
};
const DINNER: Mealtime = {
  key: 'dinner',
  label: 'Dinner time',
  rules: [/special|dosa|uttap/i, /roti|poori|parot|paratha|naan|chapat/i, /rice|biryani|meal|pulao/i],
};

/** 6–11 breakfast, 11–4 lunch, 4–7 snacks, 7 onward dinner (and before 6, which is late dinner). */
export function mealtimeAt(date: Date): Mealtime {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 6 && h < 11) return BREAKFAST;
  if (h >= 11 && h < 16) return LUNCH;
  if (h >= 16 && h < 19) return SNACKS;
  return DINNER;
}

const BOUNDARIES = [6, 11, 16, 19];

/** The current mealtime, switching on its own when the clock crosses into the next one. */
export function useMealtime(): Mealtime {
  const [meal, setMeal] = useState(() => mealtimeAt(new Date()));
  useEffect(() => {
    const now = new Date();
    const h = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const next = BOUNDARIES.find((b) => b > h) ?? BOUNDARIES[0]! + 24;
    const timer = setTimeout(() => setMeal(mealtimeAt(new Date())), (next - h) * 3_600_000 + 1000);
    return () => clearTimeout(timer);
  }, [meal]);
  return meal;
}

/** Which rule a section name matches, or -1. */
export function mealRank(meal: Mealtime, name: string): number {
  return meal.rules.findIndex((r) => r.test(name));
}

/** Sections for this mealtime first (best match first), everything else after in the shop's order. */
export function orderForMeal<T extends { name: string }>(sections: T[], meal: Mealtime): T[] {
  return sections
    .map((s, i) => ({ s, i, r: mealRank(meal, s.name) }))
    .sort((a, b) => (a.r < 0 ? Infinity : a.r) - (b.r < 0 ? Infinity : b.r) || a.i - b.i)
    .map((x) => x.s);
}
