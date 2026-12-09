import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useAppPrice } from '../../lib/appPrice';
import { createPortal } from 'react-dom';
import { ArrowLeft, Clock, Search, SearchX, X } from 'lucide-react';
import { formatPaise, isOpenAt, type MenuItem, type Vendor } from '@foodcourt/shared';
import { lockScroll, unlockScroll, useBackDismiss } from '@foodcourt/ui';
import { cx, pluralize } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { toneOfItem } from '../menu/tones';
import { byPopularity } from '../menu/meals';
import { useCart } from '../cart/cartStore';
import { DishPhoto } from '../home/DishPhoto';
import { openDish } from '../menu/dishStore';
import { buzz, flyToCart } from '../menu/flyToCart';
import { type Tone } from '../menu/tones';
import { searchMenu } from './searchMenu';

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  vegOnly: boolean;
  onVegToggle: () => void;
}

const SUGGESTIONS = ['Biriyani', 'Dosa', 'Paneer', 'Noodles', 'Rolls', 'Lassi'];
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
  const t = term.trim();
  if (t.length < 2) return loadRecent();
  const next = [t, ...loadRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: recents are a nicety
  }
  return next;
};

// Rendered synchronously when opened (see MenuScreen) so the input can take focus inside
// the tap handler; iOS only raises the keyboard for focus that happens in a user gesture.
export function SearchOverlay({ open, onClose, inputRef, vegOnly, onVegToggle }: SearchOverlayProps) {
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const price = useAppPrice();
  const [sort, setSort] = useState<'popular' | 'low' | 'high'>('popular');
  const [openNow, setOpenNow] = useState(false);
  const deferredQuery = useDeferredValue(query);

  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const menus = useLocal((s) => s.menus);
  const availability = useLocal((s) => s.availability, jsonEqual);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpen = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [recent, setRecent] = useState<string[]>(loadRecent);
  const popularSales = useLocal((s) => s.popular, jsonEqual);

  useBackDismiss(open, onClose);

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
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onCloseRef.current();
      };
      window.addEventListener('keydown', onKey);
      return () => {
        cancelAnimationFrame(frame);
        unlockScroll();
        window.removeEventListener('keydown', onKey);
      };
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setVisible(false);
    setExiting(true);
    const t = setTimeout(() => {
      setExiting(false);
      setQuery('');
    }, EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);

  const rows = useMemo(() => {
    const out: Array<{ item: MenuItem; vendor: Vendor; tone: Tone; section: string; score: number }> = [];
    for (const vendor of vendors) {
      if (openNow && (!vendor.acceptingOrders || !isOpenAt(vendor.hours, new Date()))) continue;
      const menu = menus[vendor.id];
      if (!menu) continue;
      for (const hit of searchMenu(menu, deferredQuery, vegOnly)) out.push({ item: hit.item, vendor, score: hit.score, ...toneOfItem(menu.categories, hit.item.id) });
    }
    if (sort === 'low') out.sort((a, b) => a.item.pricePaise - b.item.pricePaise);
    else if (sort === 'high') out.sort((a, b) => b.item.pricePaise - a.item.pricePaise);
    else out.sort((a, b) => a.score - b.score);
    return out;
  }, [vendors, menus, deferredQuery, vegOnly, openNow, sort]);

  // What to show before anything is typed: best sellers, shops taking orders first (a paused shop's dishes still show,
  // with Add switched off, so the screen is never empty).
  const picks = useMemo(() => {
    const out: Array<{ item: MenuItem; vendor: Vendor; tone: Tone; section: string; score: number }> = [];
    for (const vendor of [...vendors].sort((x, y) => Number(y.acceptingOrders) - Number(x.acceptingOrders))) {
      const menu = menus[vendor.id];
      if (!menu) continue;
      const pool = menu.categories.flatMap((c) => c.items).filter((i) => !availability[vendor.id]?.unavailable[i.id] && (!vegOnly || i.veg));
      for (const item of byPopularity(pool, popularSales?.[vendor.id]).slice(0, 6)) out.push({ item, vendor, score: 0, ...toneOfItem(menu.categories, item.id) });
    }
    return out.slice(0, 6);
  }, [vendors, menus, availability, popularSales, vegOnly]);

  if (!open && !exiting) return null;

  const trimmed = deferredQuery.trim();
  const best = rows[0];
  const rest = rows.slice(1);
  const bySection = new Map<string, number>();
  for (const r of rows) bySection.set(r.section, (bySection.get(r.section) ?? 0) + 1);
  const sectionText = [...bySection.entries()].slice(0, 3).map(([n, c]) => `${n} (${c})`).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const SORTS = { popular: 'Popular', low: 'Price: low', high: 'Price: high' } as const;
  const nextSort = () => setSort((v) => (v === 'popular' ? 'low' : v === 'low' ? 'high' : 'popular'));
  const chip = 'pressable h-10 shrink-0 rounded-full px-4 text-[14px] font-bold ring-1 ring-inset';

  const add = (e: React.MouseEvent<HTMLButtonElement>, item: MenuItem, vendorId: string) => {
    const first = Object.keys(useCart.getState().items).length === 0;
    useCart.getState().add(item, vendorId);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), '#FF6B1A', first);
  };
  const addButton = (r: (typeof rows)[number]) => {
    const blocked = !r.vendor.acceptingOrders || Boolean(availability[r.vendor.id]?.unavailable[r.item.id]);
    return (
      <button type="button" disabled={blocked} onClick={(e) => add(e, r.item, r.vendor.id)} aria-label={`Add ${r.item.name}`} className="pressable h-11 shrink-0 rounded-[12px] bg-accent-tint px-5 text-[14px] font-extrabold tracking-wide text-accent-ink ring-1 ring-inset ring-accent-line disabled:opacity-50">
        {blocked ? 'UNAVAILABLE' : 'ADD'}
      </button>
    );
  };
  const details = (r: (typeof rows)[number]) =>
    openDish({ item: r.item, vendorId: r.vendor.id, section: r.section, tone: r.tone, blocked: !r.vendor.acceptingOrders || Boolean(availability[r.vendor.id]?.unavailable[r.item.id]) });

  return createPortal(
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label="Search all shops" data-visible={visible} className="search-overlay fixed inset-0 z-search flex flex-col overscroll-none bg-bg">
      <div className="order-3 mx-auto w-full max-w-md shrink-0 border-t border-line/70 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:order-1 lg:border-t-0 lg:pb-3 lg:pt-[max(14px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onClose} aria-label="Close search" className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink">
            <ArrowLeft className="h-6 w-6" strokeWidth={2.2} />
          </button>
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search dishes in every shop</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink" strokeWidth={2} />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                setRecent(saveRecent(query));
                e.currentTarget.blur();
              }}
              placeholder="Search dishes in every shop"
              className="h-[52px] w-full rounded-[18px] bg-surface pl-12 pr-12 text-[17px] font-semibold text-ink shadow-[0_3px_0_rgb(var(--ink))] outline-none ring-2 ring-ink placeholder:font-medium placeholder:text-ink-3"
            />
            {query && (
              <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-surface-2 text-ink-2">
                <X className="h-4 w-4" strokeWidth={2.2} />
              </button>
            )}
          </label>
        </div>
      </div>
      {trimmed && (
        <div className="order-2 mx-auto w-full max-w-md shrink-0 border-t border-line/70 px-4 py-3">
          <div className="flex gap-2.5 overflow-x-auto">
            <span className={cx(chip, 'bg-ink text-white ring-ink')}>All <span className="ml-1 text-white/60">{rows.length}</span></span>
            <button type="button" onClick={nextSort} className={cx(chip, 'bg-surface text-ink ring-line-strong')}>Sort: {SORTS[sort]} ▾</button>
            <button type="button" aria-pressed={vegOnly} onClick={onVegToggle} className={cx(chip, vegOnly ? 'bg-ready-tint text-veg ring-veg/40' : 'bg-surface text-ink ring-line-strong')}>Veg</button>
            <button type="button" aria-pressed={openNow} onClick={() => setOpenNow((v) => !v)} className={cx(chip, openNow ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>Open now</button>
          </div>
        </div>
      )}

      <div
        ref={scrollerRef}
        onScroll={(e) => {
          // Scrolling the results puts the keyboard away, like a maps or messages app.
          if (e.currentTarget.scrollTop > 28 && document.activeElement === inputRef.current) inputRef.current?.blur();
        }}
        className="order-1 min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y] lg:order-3 lg:border-t lg:border-line/70"
      >
        <div className="mx-auto flex max-w-md flex-col justify-end px-4 pb-6" style={{ minHeight: 'calc(100% + 1px)' }}>
          {!trimmed ? (
            <div className="pt-6">
              {recent.length > 0 && (
                <section aria-label="Recent searches" className="mb-6">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-ink-3">Recent</p>
                    <button type="button" onClick={() => { try { localStorage.removeItem(RECENT_KEY); } catch { /* nothing stored */ } setRecent([]); }} className="pressable h-9 rounded-full px-3 text-[13px] font-bold text-ink-3">
                      Clear
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {recent.map((term) => (
                      <button key={term} type="button" onClick={() => setQuery(term)} className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium text-ink ring-1 ring-inset ring-line">
                        <Clock className="h-4 w-4 text-ink-3" strokeWidth={2} />
                        {term}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <p className="text-sm font-bold text-ink-3">Try</p>
              <div className="mb-6 mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS.map((term) => (
                  <button key={term} type="button" onClick={() => setQuery(term)} className="pressable h-11 rounded-full bg-surface px-4 text-sm font-medium text-ink ring-1 ring-inset ring-line">
                    {term}
                  </button>
                ))}
              </div>
              {picks.length > 0 && (
                <section aria-label="Popular right now" className="mb-6">
                  <h3 className="mb-3 text-[17px] font-extrabold tracking-tight text-ink">Popular right now</h3>
                  <ul className="grid gap-2.5">
                    {picks.map((r) => (
                      <li key={`${r.vendor.id}-${r.item.id}`} className="flex items-center gap-3 rounded-[16px] border border-line bg-surface p-2.5">
                        <button type="button" onClick={() => details(r)} aria-label={`${r.item.name}. Open for details`} className="shrink-0">
                          <DishPhoto url={r.item.imageUrl} tone={r.tone} className="h-16 w-16 rounded-[12px]" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-bold text-accent-ink">{r.section}</p>
                          <p className="text-[15px] font-extrabold leading-snug text-ink">{r.item.name}</p>
                          <p className="font-display text-[15px] font-extrabold tabular-nums text-ink">{formatPaise(price(r.item.pricePaise))}</p>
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
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-ink-3">
                <SearchX className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="mt-4 text-base font-semibold text-ink">Nothing matches “{trimmed}”</p>
              <p className="mt-1 text-sm text-ink-3">{vegOnly ? 'Veg only is on. Turn it off to see every dish.' : 'Check the spelling or try a shorter word.'}</p>
            </div>
          ) : (
            <>
              <section aria-label="Best match" className="mt-4 overflow-hidden rounded-[20px] border border-line bg-surface">
                <div className="flex gap-4 p-4">
                  <button type="button" onClick={() => details(best)} aria-label={`${best.item.name}. Open for details`} className="shrink-0">
                    <DishPhoto url={best.item.imageUrl} tone={best.tone} className="h-[96px] w-[96px] rounded-[16px]" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-ready">Best match</p>
                    <h2 className="text-[22px] font-extrabold leading-tight tracking-tight text-ink">{best.item.name}</h2>
                    {best.item.desc && <p className="mt-1 line-clamp-2 text-[13.5px] text-ink-3">{best.item.desc}</p>}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                  <span className="text-[13px] text-ink-3">{best.section} · ready in ~{best.item.prepMin ?? best.vendor.defaultPrepMin ?? 10} min</span>
                  <span className="flex items-center gap-3">
                    <b className="font-display text-[19px] tabular-nums text-ink">{formatPaise(price(best.item.pricePaise))}</b>
                    {addButton(best)}
                  </span>
                </div>
              </section>

              {rest.length > 0 && (
                <>
                  <h3 className="mb-3 mt-6 text-[17px] font-extrabold tracking-tight text-ink" aria-live="polite">
                    {pluralize(rows.length, 'result')}{sectionText ? ` · ${sectionText}` : ''}
                  </h3>
                  <ul className="grid gap-2.5">
                    {rest.map((r) => (
                      <li key={`${r.vendor.id}-${r.item.id}`} className="flex items-center gap-3 rounded-[16px] border border-line bg-surface p-2.5">
                        <button type="button" onClick={() => details(r)} aria-label={`${r.item.name}. Open for details`} className="shrink-0">
                          <DishPhoto url={r.item.imageUrl} tone={r.tone} className="h-16 w-16 rounded-[12px]" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-bold text-accent-ink">{r.section}</p>
                          <p className="text-[15px] font-extrabold leading-snug text-ink">{r.item.name}</p>
                          <p className="font-display text-[15px] font-extrabold tabular-nums text-ink">{formatPaise(price(r.item.pricePaise))}</p>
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
