import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Clock, Search, SearchX, X } from 'lucide-react';
import { formatPaise, mealRank, thumbUrlOf, type MenuItem, type Vendor } from '@foodcourt/shared';
import { VegDot, lockScroll, unlockScroll, useBackDismiss, useFocusLayer } from '@foodcourt/ui';
import { cleanLabel, cx } from '../../lib/format';
import { count, t } from '../../lib/i18n';
import { shopLine, shopState } from '../../lib/shop';
import { useVeg } from '../../lib/veg';
import { jsonEqual, useLocal } from '../../lib/store';
import { tonesFor, toneOfItem } from '../menu/tones';
import { useNav } from '../nav/navStore';
import { byPopularity } from '../menu/meals';
import { AddControl, dishLabel, whyNot } from '../menu/AddControl';
import { VegSwitch } from '../menu/VegSwitch';
import { DishPhoto } from '../home/DishPhoto';
import { openDish } from '../menu/dishStore';
import { type Tone } from '../menu/tones';
import { hasFilter, passesIntent, readIntent } from './searchIntent';
import { didYouMean, searchMenus } from './searchMenu';
import { readNative, readRoman } from './searchWords';

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  /** What to search for straight away; empty for a blank field. */
  start: () => string;
}

// Common words to start from. Not a ranking, and not called one.
const IDEAS = ['Biriyani', 'Dosa', 'Idli', 'Paneer', 'Noodles', 'Rolls', 'Lassi', 'Boba', 'Waffle', 'Fries', 'Tea'];
const TILE_COLOURS = ['--tile-1', '--tile-2', '--tile-3', '--tile-4', '--tile-5', '--tile-6'] as const;
const HINTS = ['masala dosa', 'biriyani', 'cold coffee', 'paneer roll', 'mango lassi', 'idli vada'];
const EXIT_MS = 180;

// Searches made on this phone, newest first, so the empty search screen can offer them again.
const RECENT_KEY = 'fc_recent_searches_v1';
const loadRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
};
const saveRecent = (term: string): string[] => {
  const word = term.trim();
  if (word.length < 2) return loadRecent();
  const next = [word, ...loadRecent().filter((x) => x.toLowerCase() !== word.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: recents are a nicety
  }
  return next;
};

// Rendered synchronously when opened (see MenuScreen) so the input can take focus inside
// the tap handler; iOS only raises the keyboard for focus that happens in a user gesture.
export function SearchOverlay({ open, onClose, inputRef, start }: SearchOverlayProps) {
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [sort, setSort] = useState<'popular' | 'low' | 'high'>('popular');
  const [openNow, setOpenNow] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  const vegOnly = useVeg((s) => s.on);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const deferredQuery = useDeferredValue(query);

  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const menus = useLocal((s) => s.menus);
  const availability = useLocal((s) => s.availability, jsonEqual);

  const wasOpen = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [recent, setRecent] = useState<string[]>(loadRecent);
  const popularSales = useLocal((s) => s.popular, jsonEqual);
  const [hint, setHint] = useState(0);

  useBackDismiss(open, onClose);
  // The field takes focus itself, inside the tap that opened search.
  useFocusLayer(open, rootRef, onClose, false);

  // On a phone the field sits at the bottom. The screen keeps covering everything (so the page never shows through the
  // gap iPhones leave around the keyboard's toolbar), and only lifts its content by however much the keyboard covers.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = rootRef.current;
    if (!open || !vv || !el || window.matchMedia('(min-width: 1024px)').matches) return;
    const fit = () => {
      const covered = Math.max(0, window.innerHeight - vv.offsetTop - vv.height);
      el.style.paddingBottom = `${Math.round(covered)}px`;
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      el.style.paddingBottom = '';
    };
  }, [open, visible]);

  // The hint in the empty field changes every few seconds, so the field feels alive.
  useEffect(() => {
    if (!open || query) return;
    const timer = window.setInterval(() => setHint((h) => (h + 1) % HINTS.length), 2600);
    return () => window.clearInterval(timer);
  }, [open, query]);

  // The page behind never moves: only the results list scrolls, and it never hands its scroll on to the page.
  useEffect(() => {
    const el = rootRef.current;
    if (!open || !el) return;
    const block = (e: TouchEvent) => {
      if (!scrollerRef.current?.contains(e.target as Node)) e.preventDefault();
    };
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  }, [open, visible]);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      setExiting(false);
      const frame = requestAnimationFrame(() => setVisible(true));
      lockScroll();
      setQuery(start());
      if (!start()) inputRef.current?.focus({ preventScroll: true });
      return () => {
        cancelAnimationFrame(frame);
        unlockScroll();
      };
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setVisible(false);
    setExiting(true);
    const timer = setTimeout(() => {
      setExiting(false);
      setQuery('');
      setSection(null);
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kannada and Hindi words become menu words. The same words in English letters ("majjige") only when no dish has that name.
  const asked = useMemo(() => {
    const native = readNative(deferredQuery);
    const roman = readRoman(native);
    if (!roman) return native;
    const found = searchMenus(Object.entries(menus).map(([key, menu]) => ({ key, menu })), readIntent(native).text || native, false);
    return found.some((r) => !r.hit.weak) ? native : roman;
  }, [deferredQuery, menus]);
  // "under 50", "lunch", "no egg", "nut free": the words around the dish name.
  const intent = useMemo(() => readIntent(asked), [asked]);

  const rows = useMemo(() => {
    const out: Array<{ item: MenuItem; vendor: Vendor; tone: Tone; section: string; score: number; weak: boolean }> = [];
    const sources = vendors
      .filter((v) => menus[v.id] && !(openNow && shopState(v, maintenance) !== 'open'))
      .map((v) => ({ key: v, menu: menus[v.id]! }));
    const filtered = hasFilter(intent);
    if (intent.text || !filtered) {
      for (const { key: vendor, hit } of searchMenus(sources, filtered ? intent.text : asked, vegOnly)) {
        if (passesIntent(intent, hit.item)) out.push({ item: hit.item, vendor, score: hit.score, weak: hit.weak, ...toneOfItem(menus[vendor.id]!.categories, hit.item.id) });
      }
    } else {
      // Only a filter was typed: list every dish that passes it.
      for (const { key: vendor, menu } of sources) {
        const seen = new Set<string>();
        for (const c of menu.categories) {
          if (intent.meal && mealRank(intent.meal, c) < 0) continue;
          for (const item of c.items) {
            if (seen.has(item.id) || (vegOnly && !item.veg) || !passesIntent(intent, item)) continue;
            seen.add(item.id);
            out.push({ item, vendor, score: popularSales?.[vendor.id]?.[item.id] ? -popularSales[vendor.id]![item.id]! : 0, weak: false, ...toneOfItem(menu.categories, item.id) });
          }
        }
      }
    }
    if (sort === 'low' || (sort === 'popular' && intent.cheapFirst)) out.sort((a, b) => a.item.pricePaise - b.item.pricePaise);
    else if (sort === 'high') out.sort((a, b) => b.item.pricePaise - a.item.pricePaise);
    else out.sort((a, b) => a.score - b.score);
    return out;
  }, [vendors, menus, asked, intent, vegOnly, openNow, sort, popularSales, maintenance]);

  // What to show before anything is typed: best sellers, shops taking orders first (a paused shop's dishes still show,
  // with Add switched off, so the screen is never empty).
  const picks = useMemo(() => {
    const out: Array<{ item: MenuItem; vendor: Vendor; tone: Tone; section: string; score: number; weak: boolean }> = [];
    for (const vendor of [...vendors].sort((x, y) => Number(shopState(y, maintenance) === 'open') - Number(shopState(x, maintenance) === 'open'))) {
      const menu = menus[vendor.id];
      if (!menu) continue;
      const pool = menu.categories.flatMap((c) => c.items).filter((i) => !availability[vendor.id]?.unavailable[i.id] && (!vegOnly || i.veg));
      for (const item of byPopularity(pool, popularSales?.[vendor.id]).slice(0, 6)) out.push({ item, vendor, score: 0, weak: false, ...toneOfItem(menu.categories, item.id) });
    }
    return out.slice(0, 6);
  }, [vendors, menus, availability, popularSales, vegOnly, maintenance]);

  // What a misspelt query was most likely meant to be ("biriyni" -> "biriyani"), for the line above the results.
  const mean = useMemo(
    () => (asked.trim().length >= 3 && !hasFilter(intent) ? didYouMean(vendors.flatMap((v) => (menus[v.id] ? [menus[v.id]!] : [])), asked) : null),
    [vendors, menus, asked, intent]
  );

  // Every section of every shop as a tile: the way into the menu without typing.
  const tiles = useMemo(() => {
    const out: Array<{ vendor: Vendor; id: string; name: string; count: number; photo?: string; tone: Tone; colour: string }> = [];
    for (const vendor of vendors) {
      const menu = menus[vendor.id];
      if (!menu) continue;
      const cats = menu.categories.filter((c) => c.items.length > 0);
      const tones = tonesFor(cats.map((c) => cleanLabel(c.name)));
      cats.forEach((c, i) => out.push({ vendor, id: c.id, name: cleanLabel(c.name), count: c.items.length, photo: c.items.find((x) => x.imageUrl)?.imageUrl, tone: tones[i]!, colour: '' }));
    }
    return out.sort((a, b) => b.count - a.count).slice(0, 12).map((x, i) => ({ ...x, colour: TILE_COLOURS[i % TILE_COLOURS.length]! }));
  }, [vendors, menus]);

  if (!open && !exiting) return null;

  const trimmed = deferredQuery.trim();
  // A section picked in the chips narrows the results to that shelf.
  const shown = section ? rows.filter((r) => r.section === section) : rows;
  const best = shown[0];
  const rest = shown.slice(1);
  const bySection = new Map<string, number>();
  for (const r of rows) bySection.set(r.section, (bySection.get(r.section) ?? 0) + 1);
  const sectionText = section ? '' : [...bySection.entries()].slice(0, 3).map(([n, c]) => `${n} (${c})`).join(', ');
  const openTile = (x: { vendor: Vendor; id: string }) => {
    onClose();
    // Let the search screen's history step settle first, so the new page is not undone by it.
    window.setTimeout(() => useNav.getState().go({ name: 'category', vendorId: x.vendor.id, section: x.id }), 90);
  };
  /* @translated */
  const SORTS = { popular: 'Popular', low: 'Price: low', high: 'Price: high' } as const;
  const nextSort = () => setSort((v) => (v === 'popular' ? 'low' : v === 'low' ? 'high' : 'popular'));
  const chip = 'pressable inline-flex h-11 shrink-0 items-center rounded-full px-4 text-[0.875rem] font-bold ring-1 ring-inset';

  const stateOf = (r: (typeof rows)[number]) => shopState(r.vendor, maintenance);
  const gone = (r: (typeof rows)[number]) => Boolean(availability[r.vendor.id]?.unavailable[r.item.id]);
  const label = (r: (typeof rows)[number]) => dishLabel(r.item, whyNot(stateOf(r), gone(r)), r.vendor.name);
  const addButton = (r: (typeof rows)[number]) => <AddControl item={r.item} vendorId={r.vendor.id} state={stateOf(r)} soldOut={gone(r)} className="w-[112px] shrink-0" />;
  const details = (r: (typeof rows)[number]) =>
    openDish({ item: r.item, vendorId: r.vendor.id, section: r.section, tone: r.tone });

  const searching = query !== deferredQuery;
  // Rows rise in one after another; capped so a long list does not wait.
  const rise = (i: number) => ({ animationDelay: `${Math.min(i, 9) * 38}ms` });

  return createPortal(
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={t('Search all shops')} data-visible={visible} className="search-overlay fixed inset-0 z-search flex flex-col overscroll-none bg-bg">
      <header className="shrink-0 border-b border-line/60 bg-bg">
        <div className="mx-auto max-w-md px-3 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onClose} aria-label={t('Close search')} className="pressable sx-pop grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink">
              <ArrowLeft className="h-6 w-6" strokeWidth={2.2} />
            </button>
            <label className="sx-field relative min-w-0 flex-1">
              <span className="sr-only">{t('Search dishes in every shop')}</span>
              <Search className={cx('pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink transition-transform duration-300', searching && 'sx-think')} strokeWidth={2.2} />
              <input
                ref={inputRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setSection(null); }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  setRecent(saveRecent(query));
                  e.currentTarget.blur();
                }}
                className="min-h-[3.125rem] w-full rounded-[16px] bg-surface pl-12 pr-12 text-[1.0312rem] font-semibold text-ink shadow-[0_3px_0_rgb(var(--ink))] outline-none ring-2 ring-ink transition-shadow duration-200 focus:shadow-[0_5px_0_rgb(var(--ink))]"
              />
              {!query && (
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-12 right-12 flex items-center overflow-hidden text-[1.0312rem] font-medium text-ink-3">
                  <span className="mr-1 shrink-0">{t('Search')}</span>
                  <span key={hint} className="sx-hint truncate">“{HINTS[hint]}”</span>
                </span>
              )}
              {query && (
                <button type="button" onClick={() => { setQuery(''); setSection(null); inputRef.current?.focus(); }} aria-label={t('Clear search')} className="sx-pop pressable absolute right-1 top-[3px] grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-ink-2">
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              )}
            </label>
          </div>
          {trimmed && (
            <div className="sx-chips -mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
              <VegSwitch />
              <button type="button" aria-pressed={!section} onClick={() => setSection(null)} className={cx(chip, !section ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>{t('All')}{' '}<span className={cx('ml-1 tabular-nums', !section ? 'text-white/60' : 'text-ink-3')}>{rows.length}</span></button>
              {[...bySection.entries()].map(([name, howMany]) => (
                <button key={name} type="button" aria-pressed={section === name} onClick={() => setSection(section === name ? null : name)} className={cx(chip, section === name ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
                  {name} <span className={cx('ml-1 tabular-nums', section === name ? 'text-white/80' : 'text-ink-3')}>{howMany}</span>
                </button>
              ))}
              <button type="button" aria-pressed={openNow} onClick={() => setOpenNow((v) => !v)} className={cx(chip, openNow ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>{t('Open now')}</button>
              <button type="button" onClick={nextSort} className={cx(chip, 'bg-surface text-ink ring-line-strong')}>{t('Sort')}: {t(SORTS[sort])}</button>
            </div>
          )}
        </div>
      </header>

      <div
        ref={scrollerRef}
        onScroll={(e) => {
          // Scrolling the results puts the keyboard away, like a maps or messages app.
          if (e.currentTarget.scrollTop > 28 && document.activeElement === inputRef.current) inputRef.current?.blur();
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y]"
      >
        <div className="mx-auto max-w-md px-4 pb-10" style={{ minHeight: 'calc(100% + 1px)' }}>
          {!trimmed ? (
            <div className="pt-5">
              {recent.length > 0 && (
                <section aria-label={t('Recent searches')} className="sx-rise mb-5" style={rise(0)}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-[0.875rem] font-extrabold text-ink-3">{t('Recent')}</h3>
                    <button type="button" onClick={() => { try { localStorage.removeItem(RECENT_KEY); } catch { /* nothing stored */ } setRecent([]); }} className="pressable h-11 rounded-full px-3 text-[0.875rem] font-bold text-ink-3">
                      {t('Clear')}
                    </button>
                  </div>
                  <div className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                    {recent.map((term, i) => (
                      <button key={term} type="button" onClick={() => setQuery(term)} style={rise(i + 1)} className="sx-pop pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[0.875rem] font-semibold text-ink ring-1 ring-inset ring-line">
                        <Clock className="h-3.5 w-3.5 text-ink-3" strokeWidth={2.2} />
                        {term}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section aria-label={t('Try one of these')} className="sx-rise mb-5" style={rise(1)}>
                <h3 className="text-[0.875rem] font-extrabold text-ink-3">{t('Try one of these')}</h3>
                <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                  {IDEAS.map((term, i) => (
                    <button key={term} type="button" onClick={() => setQuery(term)} style={rise(i + 2)} className="sx-pop pressable h-11 shrink-0 rounded-full bg-accent-tint px-4 text-[0.875rem] font-bold text-accent-ink ring-1 ring-inset ring-accent-line">
                      {term}
                    </button>
                  ))}
                </div>
              </section>

              {tiles.length > 0 && (
                <section aria-label={t('Browse by category')} className="mb-5">
                  <h3 className="sx-rise text-[0.875rem] font-extrabold text-ink-3" style={rise(2)}>{t('Browse by category')}</h3>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {tiles.map((x, i) => (
                      <button
                        key={`${x.vendor.id}-${x.id}`}
                        type="button"
                        onClick={() => openTile(x)}
                        style={{ ...rise(i + 3), background: `rgb(var(${x.colour}))` }}
                        className="sx-pop pressable relative flex min-h-[86px] min-w-0 flex-col items-start justify-start overflow-hidden rounded-[16px] p-2.5 text-left"
                      >
                        <span className="relative z-[1] line-clamp-2 text-[0.8125rem] font-extrabold leading-[1.1] text-ink">{x.name}</span>
                        <span className="relative z-[1] mt-0.5 text-[0.75rem] font-bold leading-tight text-ink-2">{vendors.length > 1 ? x.vendor.name : count(x.count, 'dish', 'dishes')}</span>
                        <DishPhoto url={x.photo ? (thumbUrlOf(x.photo) ?? x.photo) : undefined} tone={x.tone} className="absolute -bottom-3 -right-2.5 h-[52px] w-[52px] rounded-full" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {picks.length > 0 && (
                <section aria-label={t('Popular')} className="mb-2">
                  <h3 className="sx-rise text-[0.875rem] font-extrabold text-ink-3" style={rise(4)}>{t('Popular')}</h3>
                  <ul className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-2">
                    {picks.map((r, i) => (
                      <li key={`${r.vendor.id}-${r.item.id}`} style={rise(i + 5)} className="sx-rise flex min-w-0 items-center gap-3 rounded-[14px] border border-line bg-surface p-2">
                        <button type="button" onClick={() => details(r)} aria-label={label(r)} className="shrink-0">
                          <DishPhoto url={r.item.imageUrl} tone={r.tone} className="h-[52px] w-[52px] rounded-[10px]" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.9375rem] font-extrabold leading-snug text-ink [overflow-wrap:anywhere]">{r.item.name}</p>
                          <span className="flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] leading-snug text-ink-2">
                            <VegDot veg={r.item.veg} size="sm" /> {r.item.veg ? t('Veg') : t('Non-veg')} · {r.vendor.name}
                          </span>
                          <p className="font-display text-[0.875rem] font-extrabold tabular-nums text-ink">{formatPaise(r.item.pricePaise)}</p>
                        </div>
                        {addButton(r)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : !best ? (
            <div className="px-4 py-16 text-center">
              <span className="sx-float mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-ink-3">
                <SearchX className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p role="status" className="mt-4 text-base font-semibold text-ink">{t('Nothing matches “{words}”', { words: trimmed })}</p>
              <p className="mt-1 text-sm text-ink-3">{intent.askCounter ? t('The menu does not list every ingredient. Please ask at the counter.') : vegOnly ? t('Veg only is on. Turn it off to see every dish.') : t('Check the spelling or try a shorter word.')}</p>
              {mean && (
                <button type="button" onClick={() => setQuery(mean)} className="pressable mt-4 inline-flex h-11 items-center rounded-full bg-accent-tint px-5 text-[0.9062rem] font-extrabold text-accent-ink ring-1 ring-inset ring-accent-line">
                  {t('Did you mean “{words}”?', { words: mean })}
                </button>
              )}
            </div>
          ) : (
            <>
              {(intent.askCounter || intent.without.length > 0) && (
                <p role="note" className="mt-3 rounded-[14px] bg-prep-tint px-3.5 py-3 text-[0.875rem] leading-snug text-ink">
                  <b>{t('Please ask at the counter before you order.')}</b> {t('The menu does not list every ingredient, so Qrave cannot promise what a dish is free from.')}
                  {intent.without.length > 0 ? ` ${t('We only hid dishes that name it or are marked with it.')}` : ''}
                </p>
              )}
              {(mean || best.weak) && (
                <p className="sx-rise mt-3 flex flex-wrap items-center gap-x-1.5 text-[0.8438rem] leading-snug text-ink-2" aria-live="polite">
                  {best.weak ? `${t('No exact match for “{words}”.', { words: trimmed })} ${mean ? t('Closest matches for') : t('Showing the closest matches.')}` : t('Showing results for')}
                  {mean && (
                    <button type="button" onClick={() => { setQuery(mean); setSection(null); }} className="pressable font-extrabold text-accent-ink underline decoration-dotted underline-offset-4">
                      “{mean}”
                    </button>
                  )}
                </p>
              )}
              <section aria-label={t('Best match')} className="sx-rise mt-4 overflow-hidden rounded-[20px] border border-line bg-surface">
                <div className="flex gap-4 p-4">
                  <button type="button" onClick={() => details(best)} aria-label={label(best)} className="shrink-0">
                    <DishPhoto url={best.item.imageUrl} tone={best.tone} className="h-[96px] w-[96px] rounded-[16px]" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-[0.8125rem] font-extrabold text-ready">{t('Best match')}</p>
                    <h2 className="text-[1.375rem] font-extrabold leading-tight tracking-tight text-ink">{best.item.name}</h2>
                    {best.item.desc && <p className="mt-1 line-clamp-2 text-[0.8438rem] text-ink-3">{best.item.desc}</p>}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                  <span className="text-[0.8125rem] text-ink-3">{best.item.veg ? t('Veg') : t('Non-veg')} · {best.vendor.name} · {stateOf(best) === 'open' ? t('about {n} min', { n: best.item.prepMin ?? best.vendor.defaultPrepMin ?? 10 }) : shopLine(best.vendor, maintenance)}</span>
                  <span className="flex items-center gap-3">
                    <b className="font-display text-[1.1875rem] tabular-nums text-ink">{formatPaise(best.item.pricePaise)}</b>
                    {addButton(best)}
                  </span>
                </div>
              </section>

              {rest.length > 0 && (
                <>
                  <h3 className="mb-3 mt-6 text-[1.0625rem] font-extrabold tracking-tight text-ink" aria-live="polite">
                    {count(shown.length, 'result', 'results')}{sectionText ? ` · ${sectionText}` : ''}{section ? ` · ${section}` : ''}
                  </h3>
                  <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                    {rest.map((r, i) => (
                      <li key={`${r.vendor.id}-${r.item.id}`} style={rise(i + 2)} className="sx-rise flex min-w-0 items-center gap-3 rounded-[16px] border border-line bg-surface p-2.5">
                        <button type="button" onClick={() => details(r)} aria-label={label(r)} className="shrink-0">
                          <DishPhoto url={r.item.imageUrl} tone={r.tone} className="h-16 w-16 rounded-[12px]" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.9375rem] font-extrabold leading-snug text-ink [overflow-wrap:anywhere]">{r.item.name}</p>
                          <span className="flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] leading-snug text-ink-2">
                            <VegDot veg={r.item.veg} size="sm" /> {r.item.veg ? t('Veg') : t('Non-veg')} · {r.vendor.name}
                          </span>
                          <p className="font-display text-[0.9375rem] font-extrabold tabular-nums text-ink">{formatPaise(r.item.pricePaise)}</p>
                        </div>
                        {addButton(r)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
