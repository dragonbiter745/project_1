import { describe, expect, it } from 'vitest';
import { hasFilter, passesIntent, readIntent } from './searchIntent';

const dish = (name: string, rupees = 60, desc?: string) => ({ name, pricePaise: rupees * 100, desc });

describe('readIntent', () => {
  it('leaves a plain dish name alone', () => {
    for (const q of ['masala dosa', 'non veg', 'cold coffee', 'biryani']) {
      expect(readIntent(q).text).toBe(q);
      expect(hasFilter(readIntent(q))).toBe(false);
    }
  });
  it.each([['under 50'], ['under ₹50'], ['below rs 50'], ['less than 50 rupees']])('reads a price in "%s"', (q) => {
    expect(readIntent(q)).toMatchObject({ text: '', maxPaise: 5000 });
  });
  it('keeps the dish next to a price', () => {
    expect(readIntent('dosa under 60')).toMatchObject({ text: 'dosa', maxPaise: 6000 });
  });
  it('reads a meal and "cheap"', () => {
    expect(readIntent('Lunch')).toMatchObject({ text: '', meal: 'lunch' });
    expect(readIntent('snack')).toMatchObject({ text: '', meal: 'snacks' });
    expect(readIntent('cheap dosa')).toMatchObject({ text: 'dosa', cheapFirst: true });
  });
  it('sends allergy words to the counter', () => {
    for (const q of ['nut free', 'sugar free', 'gluten-free', 'peanut allergy', 'jain food', 'allergic to milk']) expect(readIntent(q).askCounter).toBe(true);
  });
});

describe('passesIntent', () => {
  it('"no egg" never shows egg dishes, and keeps eggless ones', () => {
    const i = readIntent('no egg');
    expect(passesIntent(i, dish('Egg Curry'))).toBe(false);
    expect(passesIntent(i, dish('Masala Omelette'))).toBe(false);
    expect(passesIntent(i, dish('Eggless Cake'))).toBe(true);
    expect(passesIntent(i, dish('Masala Dosa'))).toBe(true);
  });
  it('looks in the description too', () => {
    expect(passesIntent(readIntent('nut free'), dish('Waffle', 100, 'With Nutella and peanut'))).toBe(false);
  });
  it('uses the price on the menu, up to and including the limit', () => {
    const i = readIntent('under 50');
    expect(passesIntent(i, dish('Poha', 50))).toBe(true);
    expect(passesIntent(i, dish('Upma', 51))).toBe(false);
  });
});
