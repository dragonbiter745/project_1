import type { MenuItem, VendorMenu } from '@foodcourt/shared';

/** A spelling the diner typed, and the word on the menu it was read as. */
export interface SearchFix {
  from: string;
  to: string;
}

export interface SearchHit {
  item: MenuItem;
  /** Lower is better. */
  score: number;
  /** What the words cost on their own, without the bonuses for starting or equalling the query. */
  cost: number;
  /** Only a close match, found by allowing more mistakes because nothing matched properly. */
  weak: boolean;
  fixes: SearchFix[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------------------------------

const STOP = new Set(['and', 'with', 'the', 'of', 'a', 'in', 'n']);

export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * How a word sounds, roughly, with the ways Indian menus and phones spell it folded together:
 * biryani / biriyani / briyani, paneer / panir, chilli / chili, dosa / dosai, lassi / lasi, idli / idly.
 */
export function sound(word: string): string {
  return word
    .replace(/ch/g, 'C')
    .replace(/sh/g, 'S')
    .replace(/ph/g, 'f')
    .replace(/[kgtdb]h/g, (m) => m[0]!)
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/c/g, 'k')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1');
}

/** The consonants of a word's sound: survives dropped and swapped vowels. */
const bones = (s: string): string => s.replace(/[aeiou]/g, '');

/** Edit distance counting a swap of two neighbouring letters as one mistake; gives up above `max`. */
function distance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = new Array<number>(lb + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[lb]!;
}

function letters(s: string): Uint8Array {
  const f = new Uint8Array(26);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) - 97;
    if (c >= 0 && c < 26 && f[c]! < 255) f[c]!++;
  }
  return f;
}

/** How many mistakes a word of this length may carry: none in tiny words, more in long ones. */
const allowed = (len: number, relaxed: boolean): number =>
  len <= 3 ? 0 : relaxed ? (len <= 4 ? 1 : len <= 6 ? 2 : len <= 9 ? 3 : 4) : len <= 6 ? 1 : len <= 9 ? 2 : 3;

// ---------------------------------------------------------------------------------------------------------------------
// Index: built once per menu, so typing stays instant
// ---------------------------------------------------------------------------------------------------------------------

interface Word {
  t: string;
  sound: string;
  bones: string;
  /** How many dishes use this word: the commoner spelling wins when suggesting. */
  n: number;
}

interface Entry {
  item: MenuItem;
  name: string;
  joined: string;
  /** How many of each letter the name has: a cheap way to rule a dish out before comparing closely. */
  freq: Uint8Array;
  /** Where each word of the name begins inside `joined`. */
  starts: number[];
  nameWords: string[];
  catWords: string[];
  veg: boolean;
}

interface Index {
  entries: Entry[];
  vocab: Map<string, Word>;
}

const indexes = new WeakMap<VendorMenu, Index>();

function indexOf(menu: VendorMenu): Index {
  const hit = indexes.get(menu);
  if (hit) return hit;
  const vocab = new Map<string, Word>();
  const learn = (t: string) => {
    const w = vocab.get(t);
    if (w) w.n++;
    else {
      const s = sound(t);
      vocab.set(t, { t, sound: s, bones: bones(s), n: 1 });
    }
  };
  const entries: Entry[] = [];
  for (const cat of menu.categories) {
    const catWords = normalize(cat.name).split(' ').filter(Boolean);
    for (const item of cat.items) {
      const name = normalize(item.name);
      const nameWords = name.split(' ').filter(Boolean);
      for (const w of new Set([...nameWords, ...catWords])) learn(w);
      const joined = nameWords.join('');
      const starts: number[] = [];
      let at = 0;
      for (const w of nameWords) {
        starts.push(at);
        at += w.length;
      }
      entries.push({ item, name, joined, freq: letters(joined), starts, nameWords, catWords, veg: item.veg });
    }
  }
  const index = { entries, vocab };
  indexes.set(menu, index);
  return index;
}

// ---------------------------------------------------------------------------------------------------------------------
// Matching one typed word against one menu word. Lower cost is a closer match; Infinity is no match.
// ---------------------------------------------------------------------------------------------------------------------

function wordCost(q: string, qSound: string, qBones: string, w: Word, last: boolean, relaxed = false): number {
  const t = w.t;
  if (q === t) return 0;
  // Still typing the last word: a start of the word counts as a match.
  if (last && q.length >= 2 && t.startsWith(q)) return 0.25 + 0.02 * (t.length - q.length);
  if (q.length >= 4 && t.length > q.length && t.includes(q)) return 0.7;

  let best = Infinity;
  const len = q.length;

  // Slips of the finger: a swapped, dropped, extra or neighbouring letter.
  const k = allowed(len, relaxed);
  if (k > 0 && (q[0] === t[0] || len >= 5)) {
    const d = distance(q, t, k);
    if (d <= k) best = Math.min(best, 1 + 0.7 * d);
  }
  // Typed so far, with a slip in what is typed: compare with the same-length start of the word.
  if (last && len >= 4) {
    const kk = len >= 7 ? 2 : 1;
    for (let l = len - 1; l <= len + 1; l++) {
      if (l < 3 || l > t.length) continue;
      const d = distance(q, t.slice(0, l), kk);
      if (d <= kk) best = Math.min(best, 0.9 + 0.7 * d);
    }
  }
  // Same sound, different spelling.
  if (qSound === w.sound && qSound.length >= 2 && len >= 3) best = Math.min(best, 1.1);
  else if (qSound.length >= 5 && Math.abs(qSound.length - w.sound.length) <= 1 && distance(qSound, w.sound, 1) <= 1) best = Math.min(best, 1.9);
  if (last && qSound.length >= 4 && w.sound.startsWith(qSound)) best = Math.min(best, 1.0);
  // Same consonants in the same order: vowels dropped or swapped.
  if (len >= 5 && qBones.length >= 3 && qBones === w.bones && q[0] === t[0]) best = Math.min(best, 1.8);
  // Typed with no vowels at all, the way people text it: msl, smbr, cff, lmn, chkn.
  if (len >= 3 && !/[aeiou]/.test(q) && qBones.length >= 2) {
    if (qBones === w.bones) best = Math.min(best, 1.7);
    else if (qBones.length >= 4 && distance(qBones, w.bones, 1) <= 1) best = Math.min(best, 2.1);
  }
  return best;
}

/** A typed word or phrase set against a dish name with its spaces removed: run-together or split words, and slips inside them. */
function joinedCost(q: string, e: Entry, relaxed = false): number {
  const joined = e.joined;
  if (q.length < 4) return Infinity;
  if (joined.includes(q)) return 0.9;
  // Slips inside run-together words only for longer words: short ones would match anything.
  if (q.length < (relaxed ? 6 : 7)) return Infinity;
  const k = allowed(q.length, relaxed) - (relaxed ? 1 : 0);
  // Within k mistakes the two share all but about k letters: if far fewer are shared, skip the close comparison.
  const need = letters(q);
  let shared = 0;
  for (let c = 0; c < 26; c++) shared += Math.min(need[c]!, e.freq[c]!);
  if (shared < q.length - k - 1) return Infinity;
  let best = Infinity;
  // A close match starts where a word starts, never in the middle of one ("ramel" inside "caramel").
  for (let l = q.length - 1; l <= q.length + 1; l++) {
    for (const i of e.starts) {
      if (i + l > joined.length) continue;
      const d = distance(q, joined.slice(i, i + l), k);
      if (d <= k) best = Math.min(best, 1.6 + 0.7 * d);
    }
  }
  return best;
}

interface Prepared {
  words: string[];
  perWord: Array<Map<string, number>>;
}

function prepare(index: Index, q: string, relaxed: boolean): Prepared {
  const all = q.split(' ');
  const words = all.length > 1 ? all.filter((w) => !STOP.has(w)) : all;
  const usable = words.length ? words : all;
  const perWord = usable.map((word, i) => {
    const s = sound(word);
    const b = bones(s);
    const last = i === usable.length - 1;
    const m = new Map<string, number>();
    for (const w of index.vocab.values()) {
      const c = wordCost(word, s, b, w, last, relaxed);
      if (c < Infinity) m.set(w.t, c);
    }
    return m;
  });
  return { words: usable, perWord };
}

// ---------------------------------------------------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------------------------------------------------

const CATEGORY_PENALTY = 0.8;
const MISSING_WORD = 3.5;
const WEAK_LIMIT = 60;

function scan(index: Index, q: string, vegOnly: boolean, relaxed: boolean): { full: SearchHit[]; partial: SearchHit[]; words: number } {
  const { words, perWord } = prepare(index, q, relaxed);
  const phrase = words.join('');
  const full: SearchHit[] = [];
  const partial: SearchHit[] = [];

  for (const e of index.entries) {
    if (vegOnly && !e.veg) continue;
    let total = 0;
    let found = 0;
    const fixes: SearchFix[] = [];
    for (let i = 0; i < words.length; i++) {
      const m = perWord[i]!;
      let best = Infinity;
      let via = '';
      for (const t of e.nameWords) {
        const c = m.get(t);
        if (c !== undefined && c < best) {
          best = c;
          via = t;
        }
      }
      for (const t of e.catWords) {
        const c = m.get(t);
        if (c !== undefined && c + CATEGORY_PENALTY < best) {
          best = c + CATEGORY_PENALTY;
          via = t;
        }
      }
      if (best === Infinity) {
        const c = joinedCost(words[i]!, e, relaxed);
        if (c < Infinity) best = c;
      }
      if (best < Infinity) {
        found++;
        total += best;
        if (via && best > 0.3 && via !== words[i]) fixes.push({ from: words[i]!, to: via });
      }
    }
    if (found === words.length) {
      full.push(finish(e, total, q, words.length, fixes, relaxed));
      continue;
    }
    // The whole phrase against the whole name: "bir yani", "masaladosa", "chiken biriyni".
    if (words.length > 1) {
      const c = joinedCost(phrase, e, relaxed);
      if (c < Infinity) {
        full.push(finish(e, c, q, words.length, fixes, relaxed));
        continue;
      }
    }
    if (words.length > 1 && found > 0) partial.push(finish(e, total + (words.length - found) * MISSING_WORD, q, words.length, fixes, relaxed));
  }
  return { full, partial, words: words.length };
}

const byScore = (a: SearchHit, b: SearchHit) => a.score - b.score || a.item.name.length - b.item.name.length;

export function searchMenu(menu: VendorMenu, query: string, vegOnly: boolean): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const index = indexOf(menu);

  const strict = scan(index, q, vegOnly, false);
  let hits = strict.full;
  let n = strict.words;
  if (hits.length === 0) {
    // Nothing matched properly: allow more mistakes, and say so by marking the hits weak.
    const loose = scan(index, q, vegOnly, true);
    if (loose.full.length > 0) {
      hits = loose.full;
      n = loose.words;
    } else hits = strict.partial.length > 0 ? strict.partial : loose.partial;
  }
  hits.sort(byScore);
  if (hits.length > 0 && hits[0]!.weak) {
    // Closest matches only: the best group, never a flood.
    const best = hits[0]!.cost;
    return bestGuesses(hits.filter((h) => h.cost <= best + 0.5));
  }
  if (hits.length > 0 && !hits[0]!.weak) {
    // A clear winner: drop what only matches by a stretch.
    let best = Infinity;
    for (const h of hits) if (h.cost < best) best = h.cost;
    if (best <= 1.2 * n) return hits.filter((h) => h.cost <= best + 2.8);
  }
  return hits;
}

/**
 * Search several shops at once. A proper match in any shop beats weak guesses in every shop; with only guesses, the best
 * few from all shops together are kept.
 */
export function searchMenus<K>(sources: Array<{ key: K; menu: VendorMenu }>, query: string, vegOnly: boolean): Array<{ key: K; hit: SearchHit }> {
  const all = sources.flatMap(({ key, menu }) => searchMenu(menu, query, vegOnly).map((hit) => ({ key, hit })));
  if (all.some((r) => !r.hit.weak)) return all.filter((r) => !r.hit.weak);
  all.sort((a, b) => a.hit.cost - b.hit.cost);
  const best = all[0]?.hit.cost ?? 0;
  const near = all.filter((r) => r.hit.cost <= best + 0.5);
  const kept = new Set(bestGuesses(near.map((r) => r.hit)));
  return near.filter((r) => kept.has(r.hit));
}

/** Weak hits from the one or two likeliest guessed words: every dish for those, nothing for the rest. */
function bestGuesses(hits: SearchHit[]): SearchHit[] {
  const order: string[] = [];
  const groups = new Map<string, SearchHit[]>();
  for (const h of hits) {
    const sig = h.fixes.map((f) => f.to).join(' ');
    let g = groups.get(sig);
    if (!g) {
      g = [];
      groups.set(sig, g);
      order.push(sig);
    }
    g.push(h);
  }
  return order.slice(0, 2).flatMap((sig) => groups.get(sig)!).slice(0, WEAK_LIMIT);
}

function finish(e: Entry, total: number, q: string, nWords: number, fixes: SearchFix[], weak: boolean): SearchHit {
  let score = total;
  if (e.name === q) score -= 3;
  else if (e.name.startsWith(q)) score -= 2;
  else if (e.name.includes(q)) score -= 1;
  if (nWords === 1 && e.nameWords[0] && e.nameWords[0].startsWith(q)) score -= 0.3;
  return { item: e.item, score: score + e.name.length * 0.002, cost: total, weak, fixes };
}

// ---------------------------------------------------------------------------------------------------------------------
// "Did you mean": what the typed words were most likely meant to be.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The query with each misspelt word replaced by the closest word on the menus, or null when everything typed is already
 * a word on the menu (or the start of one). The commoner word wins a tie.
 */
export function didYouMean(menus: VendorMenu[], query: string): string | null {
  const q = normalize(query);
  if (!q) return null;
  const indexList = menus.map(indexOf);
  const all = q.split(' ');
  const words = all.length > 1 ? all.filter((w) => !STOP.has(w)) : all;
  let changed = false;
  const out = words.map((word, i) => {
    const last = i === words.length - 1;
    const s = sound(word);
    const b = bones(s);
    let exact = false;
    let best: { t: string; c: number; n: number } | null = null;
    for (const idx of indexList) {
      for (const w of idx.vocab.values()) {
        if (w.t === word || (last && word.length >= 2 && w.t.startsWith(word))) {
          exact = true;
          break;
        }
        const c = wordCost(word, s, b, w, last, true);
        if (c < Infinity && (!best || c < best.c - 1e-9 || (Math.abs(c - best.c) < 1e-9 && w.n > best.n))) best = { t: w.t, c, n: w.n };
      }
      if (exact) break;
    }
    if (exact || !best) return word;
    changed = true;
    return best.t;
  });
  return changed ? out.join(' ') : null;
}
