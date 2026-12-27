import { create } from 'zustand';
import { setUiWords } from '@foodcourt/ui';

/**
 * English is the key, so English costs nothing and a missing line falls back to readable English. Kannada and Hindi
 * are their own chunks, fetched only when picked. Dish and shop names stay as the shop wrote them.
 */
export type Lang = 'en' | 'kn' | 'hi';
export type Dict = Record<string, string>;
export const LANGS: Array<{ key: Lang; name: string; short: string }> = [
  { key: 'en', name: 'English', short: 'EN' },
  { key: 'kn', name: 'ಕನ್ನಡ', short: 'ಕ' },
  { key: 'hi', name: 'हिन्दी', short: 'हि' },
];
/** Text size on top of the phone's own setting; everything on the page is sized from it. */
export type TextSize = 100 | 115 | 130;

const LANG_KEY = 'qrave.lang';
const SIZE_KEY = 'qrave.text';
const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const save = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // storage blocked: the choice lasts for this visit
  }
};

let dict: Dict = {};
export const useLang = create<{ lang: Lang; size: TextSize }>(() => ({ lang: 'en', size: 100 }));

const load: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Dict }>> = {
  kn: () => import('../i18n/kn'),
  hi: () => import('../i18n/hi'),
};

export async function setLang(lang: Lang, remember = true): Promise<void> {
  const next = lang === 'en' ? {} : (await load[lang]()).default;
  dict = next;
  if (remember) save(LANG_KEY, lang);
  document.documentElement.lang = lang === 'en' ? 'en-IN' : `${lang}-IN`;
  useLang.setState({ lang });
}

/** Set once letters are about 20% larger than usual, whoever asked for it: tight rows then stack (`big:` in classes). */
function markBigText(): void {
  const root = document.documentElement;
  root.toggleAttribute('data-big', parseFloat(getComputedStyle(root).fontSize) >= 19);
}

export function setTextSize(size: TextSize): void {
  save(SIZE_KEY, String(size));
  // A percentage keeps the phone's or browser's own text size as the base.
  document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
  markBigText();
  useLang.setState({ size });
}

/** Runs once before the first paint, so a returning diner sees their own language, not a flash of English. */
export async function restoreLook(): Promise<void> {
  const size = Number(read(SIZE_KEY));
  if (size === 115 || size === 130) setTextSize(size);
  else markBigText();
  const lang = read(LANG_KEY);
  if (lang !== 'kn' && lang !== 'hi') return;
  // A slow or missing chunk must not hold the menu back: after a moment the page starts in English and changes over.
  await Promise.race([setLang(lang, false).catch(() => undefined), new Promise((r) => setTimeout(r, 2500))]);
}

export function t(text: string, vars?: Record<string, string | number>): string {
  const line = dict[text] ?? text;
  return vars ? line.replace(/\{(\w+)\}/g, (all, k: string) => String(vars[k] ?? all)) : line;
}

/**
 * A sentence the server (or the shared coupon rules) wrote, in the diner's language. Its amounts and names are read back
 * out of it: "Add ₹40 more…" is the line "Add {amount} more…". What the dictionary does not know stays in English.
 */
export function said(text: string): string {
  if (dict[text]) return dict[text]!;
  for (const key of Object.keys(dict)) {
    // Only whole sentences: a short label with a blank in it would match almost anything.
    if (!key.includes('{') || key.replace(/\{\w+\}/g, '').length < 24) continue;
    const names: string[] = [];
    const pattern = key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, k: string) => (names.push(k), '(.+?)'));
    const m = new RegExp(`^${pattern}$`).exec(text);
    if (m) return t(key, Object.fromEntries(names.map((k, i) => [k, m[i + 1]!])));
  }
  return text;
}

setUiWords(t);

/** "1 dish" / "3 dishes", with the number put where the language wants it. */
export const count = (n: number, one: string, many: string): string => t(n === 1 ? `{n} ${one}` : `{n} ${many}`, { n });
