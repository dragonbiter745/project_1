import { describe, expect, it } from 'vitest';
import type { VendorMenu } from '@foodcourt/shared';
import { didYouMean, normalize, searchMenu, searchMenus, sound } from './searchMenu';

let n = 0;
const dish = (name: string, veg = true) => ({ id: `d${++n}`, name, veg, pricePaise: 10000 });
const menuOf = (cats: Record<string, Array<ReturnType<typeof dish>>>): VendorMenu =>
  ({ categories: Object.entries(cats).map(([name, items], i) => ({ id: `c${i}`, name, items })) }) as unknown as VendorMenu;

const MENU = menuOf({
  'Rice & Biriyani': [dish('Chicken Biriyani', false), dish('Veg Biriyani'), dish('Donne Biriyani Rice', false), dish('Sambar Rice')],
  'Dosa Items': [dish('Masala Dosa'), dish('Paneer Masala Dosa'), dish('Plain Dosa'), dish('Idli (2) + Vada')],
  Snacks: [dish('Paneer Roll'), dish('Chicken Lollipop', false), dish('Butter Milk'), dish('Chilli Gobi')],
  'Lassi & Drinks': [dish('Sweet Lassi'), dish('Mango Lassi'), dish('Cold Coffee'), dish('Filter Coffee')],
});

const names = (q: string, veg = false) => searchMenu(MENU, q, veg).map((h) => h.item.name);
const top = (q: string, k = 3) => names(q).slice(0, k);

describe('words and sounds', () => {
  it('folds accents, case and punctuation', () => {
    expect(normalize('  Crème   Brûlée! ')).toBe('creme brulee');
    expect(normalize('Rice & Biriyani')).toBe('rice and biriyani');
  });
  it('gives different spellings of one word the same sound', () => {
    expect(sound('biryani')).toBe(sound('biriyani'));
    expect(sound('panir')).toBe(sound('paneer'));
    expect(sound('chili')).toBe(sound('chilli'));
    expect(sound('idly')).toBe(sound('idli'));
    expect(sound('lasi')).toBe(sound('lassi'));
  });
});

describe('exact and partial words', () => {
  it('finds a dish by a word in its name', () => {
    expect(names('biriyani')).toContain('Chicken Biriyani');
    expect(names('lollipop')).toEqual(['Chicken Lollipop']);
  });
  it('finds a dish while it is still being typed', () => {
    expect(top('bir', 5)).toContain('Veg Biriyani');
    expect(top('masa', 3)).toContain('Masala Dosa');
    expect(names('paneer ma')).toContain('Paneer Masala Dosa');
  });
  it('needs every word, and finds the dish that has them all', () => {
    expect(names('chicken biriyani')[0]).toBe('Chicken Biriyani');
    expect(names('paneer dosa')).toEqual(['Paneer Masala Dosa']);
  });
  it('puts a name that starts with the query first', () => {
    expect(names('masala')[0]).toBe('Masala Dosa');
  });
  it('honours veg only', () => {
    expect(names('biriyani', true)).not.toContain('Chicken Biriyani');
    expect(names('biriyani', true)).toContain('Veg Biriyani');
  });
});

describe('spelling mistakes', () => {
  it.each([
    ['swapped letters', 'biriyain', 'Veg Biriyani'],
    ['a dropped letter', 'biriyni', 'Veg Biriyani'],
    ['an extra letter', 'biriyaani', 'Veg Biriyani'],
    ['the wrong key', 'biriyabi', 'Veg Biriyani'],
    ['another spelling', 'biryani', 'Veg Biriyani'],
    ['a shorter spelling', 'briyani', 'Veg Biriyani'],
    ['paneer as panir', 'panir roll', 'Paneer Roll'],
    ['paneer with a typo', 'panner roll', 'Paneer Roll'],
    ['masala with a typo', 'masla dosa', 'Masala Dosa'],
    ['dosa spelt dosai', 'dosai', 'Plain Dosa'],
    ['idli as idly', 'idly', 'Idli (2) + Vada'],
    ['lassi spelt lasi', 'lasi', 'Sweet Lassi'],
    ['chilli as chili', 'chili gobi', 'Chilli Gobi'],
    ['coffee with a typo', 'cofee', 'Cold Coffee'],
  ])('finds the dish despite %s ("%s")', (_what, query, dishName) => {
    expect(names(query)).toContain(dishName);
  });

  it('copes with several mistakes in a long word', () => {
    expect(top('biriayni', 6)).toContain('Veg Biriyani');
    expect(top('chickn bieryani')).toContain('Chicken Biriyani');
    expect(names('lolipoop')).toContain('Chicken Lollipop');
  });

  it('finds the dish when only one word of the name is misspelt', () => {
    expect(names('chiken biriyani')[0]).toBe('Chicken Biriyani');
    expect(names('paneer masla')[0]).toBe('Paneer Masala Dosa');
    expect(names('mnago lassi')[0]).toBe('Mango Lassi');
  });

  it('reads vowel-less texting', () => {
    expect(names('smbr')).toContain('Sambar Rice');
    expect(names('msl dosa')[0]).toBe('Masala Dosa');
    expect(names('chkn biriyani')[0]).toBe('Chicken Biriyani');
  });

  it('finds words typed together or split apart', () => {
    expect(names('masaladosa')[0]).toBe('Masala Dosa');
    expect(names('coldcoffee')[0]).toBe('Cold Coffee');
    expect(names('bir yani')).toContain('Veg Biriyani');
  });

  it('puts the exact spelling above a guessed one', () => {
    expect(names('lassi').slice(0, 2).sort()).toEqual(['Mango Lassi', 'Sweet Lassi']);
    expect(searchMenu(MENU, 'biriyani', false).every((h) => !h.weak)).toBe(true);
  });
});

describe('what is not on the menu', () => {
  it('returns nothing for words nothing resembles', () => {
    for (const q of ['sushi', 'zzxxyy', 'qqqqq', 'hamburger', 'pizza']) expect(searchMenu(MENU, q, false)).toEqual([]);
  });
  it('never passes a stretch off as a proper match', () => {
    // "laptop" is close enough to "lollipop" to be offered, but only ever as the closest guess.
    expect(searchMenu(MENU, 'laptop', false).every((h) => h.weak)).toBe(true);
  });
  it('marks heavy typos weak, so the screen can say they are only the closest', () => {
    const weak = searchMenu(MENU, 'paerr', false);
    expect(weak.map((h) => h.item.name)).toContain('Paneer Roll');
    expect(weak.every((h) => h.weak)).toBe(true);
  });
  it('treats one swapped pair of letters as a proper match, not a guess', () => {
    const r = searchMenu(MENU, 'paenr', false);
    expect(r.map((h) => h.item.name)).toContain('Paneer Roll');
    expect(r.every((h) => !h.weak)).toBe(true);
  });
});

describe('several shops at once', () => {
  const other = menuOf({ Drinks: [dish('Black Americano'), dish('Strawberry Lassi')] });
  const both = [
    { key: 'a', menu: MENU },
    { key: 'b', menu: other },
  ];
  it('lets a proper match in one shop beat guesses in another', () => {
    expect(searchMenus(both, 'smbr', false).map((r) => r.hit.item.name)).toEqual(['Sambar Rice']);
  });
  it('keeps shops apart', () => {
    const rows = searchMenus(both, 'lassi', false);
    expect(new Set(rows.map((r) => r.key))).toEqual(new Set(['a', 'b']));
  });
});

describe('did you mean', () => {
  const menus = [MENU];
  it('offers the corrected spelling', () => {
    expect(didYouMean(menus, 'biriyni')).toBe('biriyani');
    expect(didYouMean(menus, 'chikn biriyni')).toBe('chicken biriyani');
    expect(didYouMean(menus, 'mnago lassi')).toBe('mango lassi');
  });
  it('stays quiet when everything typed is on the menu or the start of it', () => {
    expect(didYouMean(menus, 'biriyani')).toBeNull();
    expect(didYouMean(menus, 'bir')).toBeNull();
    expect(didYouMean(menus, 'paneer roll')).toBeNull();
  });
  it('prefers the commoner spelling', () => {
    const m = menuOf({ A: [dish('Idly Vada'), dish('Idly Sambar'), dish('Idli Fry')] });
    expect(didYouMean([m], 'idlii')).toBe('idly');
  });
});
