import type { CSSProperties } from 'react';

/**
 * Every menu section gets a food colour and a small painted glyph, picked from its name, so any shop's
 * menu reads like a painted menu board without anyone choosing colours. Sections that match no rule
 * take the next colour from the fallback ring, so neighbours never repeat.
 *
 * c = the colour itself, t = its tint (section and card backgrounds), k = text on the tint (5:1+),
 * o = text on the colour (the stepper).
 */
export type GlyphName = 'idli' | 'bowl' | 'dosa' | 'spdosa' | 'roti' | 'rice' | 'samosa' | 'boba' | 'waffle' | 'cup' | 'plate';

export interface Tone {
  c: string;
  t: string;
  k: string;
  o: string;
  glyph: GlyphName;
}

const T = (c: string, t: string, k: string, o: string, glyph: GlyphName): Tone => ({ c, t, k, o, glyph });

const YELLOW = T('#F5B800', '#FFF6D6', '#6B4A00', '#2A1B00', 'idli');
const LIME = T('#74B816', '#EEF8DC', '#3B6200', '#1F3300', 'bowl');
const RED = T('#E8462A', '#FFE9E4', '#9A2512', '#FFFFFF', 'dosa');
const RASPBERRY = T('#C2255C', '#FFE4EE', '#8A1440', '#FFFFFF', 'spdosa');
const AMBER = T('#E67700', '#FFF0DC', '#8A4300', '#2E1600', 'roti');
const TEAL = T('#099268', '#DDF7EF', '#06664A', '#FFFFFF', 'rice');
const CYAN = T('#0C8599', '#DDF5F9', '#0B5F6C', '#FFFFFF', 'samosa');
const VIOLET = T('#7950F2', '#F0E9FF', '#5A2DA8', '#FFFFFF', 'boba');
const PINK = T('#E64980', '#FFE6EF', '#A61E4D', '#FFFFFF', 'waffle');
const BLUE = T('#3B5BDB', '#E6EBFF', '#2B3FA6', '#FFFFFF', 'cup');

const RULES: Array<[RegExp, Tone]> = [
  [/special|premium|signature|chef/i, RASPBERRY],
  [/dosa|uttap/i, RED],
  [/breakfast|idl[iy]|tiffin|combo/i, YELLOW],
  [/pongal|paddu|upma|poha|khichdi/i, LIME],
  [/roti|poori|puri|parot|paratha|naan|chapat|bread/i, AMBER],
  [/rice|biryani|pulao|palav|meal|thali/i, TEAL],
  [/snack|chaat|starter|fries|momo|roll|bite/i, CYAN],
  [/boba|shake|smoothie|juice|mocktail|ice ?cream|cool/i, VIOLET],
  [/waffle|dessert|sweet|cake|pastr|brownie/i, PINK],
  [/beverage|drink|tea|coffee|chai/i, BLUE],
];
const RING = [YELLOW, RED, TEAL, VIOLET, AMBER, BLUE, PINK, CYAN, LIME, RASPBERRY];

export function toneFor(name: string, index: number): Tone {
  for (const [rule, tone] of RULES) if (rule.test(name)) return tone;
  return { ...RING[index % RING.length]!, glyph: 'plate' };
}

/** One tone per section, with neighbours that matched the same rule nudged apart. */
export function tonesFor(names: string[]): Tone[] {
  const out: Tone[] = [];
  names.forEach((name, i) => {
    let tone = toneFor(name, i);
    if (i > 0 && out[i - 1]!.c === tone.c) tone = { ...RING[(i + 3) % RING.length]!, glyph: tone.glyph };
    out.push(tone);
  });
  return out;
}

export const toneStyle = (tone: Tone): CSSProperties =>
  ({ '--tn': tone.c, '--tn-t': tone.t, '--tn-k': tone.k, '--tn-o': tone.o }) as CSSProperties;

const PATHS: Record<GlyphName, string> = {
  idli: '<ellipse cx="24" cy="37" rx="21" ry="5.5" fill="currentColor" opacity=".22"/><path d="M5 35c0-7 4-11 9.5-11S24 28 24 35z" fill="#fff" stroke="currentColor" stroke-width="2.6"/><path d="M24 35c0-7 4-11 9.5-11S43 28 43 35z" fill="#fff" stroke="currentColor" stroke-width="2.6"/>',
  bowl: '<path d="M5 24h38c0 9-8 16-19 16S5 33 5 24z" fill="currentColor"/><path d="M9 24c1-6 7-10 15-10s14 4 15 10" fill="#fff" stroke="currentColor" stroke-width="2.6"/><circle cx="20" cy="18.5" r="1.7" fill="currentColor"/><circle cx="27.5" cy="17.5" r="1.7" fill="currentColor"/>',
  dosa: '<ellipse cx="24" cy="37" rx="21" ry="5.5" fill="currentColor" opacity=".22"/><path d="M5 33 39 13c3-1.6 6 2 4 4.6L12 39c-4 2-9-2-7-6z" fill="currentColor"/><path d="M13 31 35 18" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>',
  spdosa: '<ellipse cx="24" cy="37" rx="21" ry="5.5" fill="currentColor" opacity=".22"/><path d="M5 33 39 13c3-1.6 6 2 4 4.6L12 39c-4 2-9-2-7-6z" fill="currentColor"/><path d="M38 24l1.7 3.6 3.6 1.7-3.6 1.7L38 34.6l-1.7-3.6-3.6-1.7 3.6-1.7z" fill="currentColor"/><path d="M10 9l1.2 2.4 2.4 1.2-2.4 1.2L10 16.2l-1.2-2.4-2.4-1.2 2.4-1.2z" fill="currentColor"/>',
  roti: '<circle cx="24" cy="25" r="17" fill="currentColor"/><circle cx="24" cy="25" r="11.5" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 4" opacity=".8"/><circle cx="18" cy="20" r="2" fill="#fff" opacity=".7"/><circle cx="29" cy="29" r="2.4" fill="#fff" opacity=".7"/>',
  rice: '<path d="M6 26h36c0 8-8 14-18 14S6 34 6 26z" fill="currentColor"/><path d="M10 26c0-8 6-13 14-13s14 5 14 13z" fill="#fff" stroke="currentColor" stroke-width="2.6"/><path d="M18 21h3M25 18.5h3M21.5 23.5h3M29 22h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  samosa: '<path d="M24 9 41 38H7z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M24 16v17M17.5 30.5l6.5-3.8 6.5 3.8" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".75"/>',
  boba: '<path d="M12 15h24l-3 27H15z" fill="currentColor"/><rect x="10" y="10" width="28" height="5.5" rx="2.75" fill="currentColor"/><path d="M27 10 31 2.5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><g fill="#fff" opacity=".85"><circle cx="19" cy="36" r="2.2"/><circle cx="25" cy="38" r="2.2"/><circle cx="29.5" cy="34" r="2.2"/><circle cx="22" cy="31" r="2.2"/></g>',
  waffle: '<rect x="7" y="11" width="34" height="29" rx="8" fill="currentColor"/><path d="M18.3 11v29M29.7 11v29M7 20.7h34M7 30.3h34" stroke="#fff" stroke-width="2" opacity=".7"/><path d="M19 7c4 0 4 5 8 5" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/>',
  cup: '<path d="M11 18h22l-2.5 22h-17z" fill="currentColor"/><path d="M33 22h3a4 4 0 0 1 0 8h-4.2" stroke="currentColor" stroke-width="3" fill="none"/><path d="M17 13c0-3 3-3 3-6M24 13c0-3 3-3 3-6" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
  plate: '<ellipse cx="24" cy="30" rx="20" ry="10" fill="currentColor" opacity=".25"/><ellipse cx="24" cy="27" rx="20" ry="10" fill="#fff" stroke="currentColor" stroke-width="2.6"/><ellipse cx="24" cy="27" rx="11" ry="5" fill="currentColor"/>',
};

/** Fixed SVG markup from this file only, never menu text, so injecting it is safe. */
export function Glyph({ name, className }: { name: GlyphName; className?: string }) {
  return <svg viewBox="0 0 48 48" aria-hidden className={className} dangerouslySetInnerHTML={{ __html: PATHS[name] }} />;
}

const FALLBACK = { tone: { ...YELLOW, glyph: 'plate' as GlyphName }, section: '' };

/** The colour and section name a dish has on its shop's menu, for lists outside the menu (search, favourites). */
export function toneOfItem(categories: Array<{ name: string; items: Array<{ id: string }> }> | undefined, itemId: string): { tone: Tone; section: string } {
  const cats = categories ?? [];
  const index = cats.findIndex((c) => c.items.some((i) => i.id === itemId));
  if (index < 0) return FALLBACK;
  const names = cats.map((c) => c.name.replace(/^[^\p{L}\p{N}]+/u, '').trim());
  return { tone: tonesFor(names)[index]!, section: names[index]! };
}
