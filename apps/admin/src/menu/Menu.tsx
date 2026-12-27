import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Search } from 'lucide-react';
import { setItemAvailable } from '@foodcourt/firebase-client/ops';
import { shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { MEAL_LABELS, formatPaise, isFavourite, mealsOf, thumbUrlOf, type MenuCategory, type MenuItem } from '@foodcourt/shared';
import { Button, Monogram, Skeleton, VegDot, cx, run } from '@foodcourt/ui';
import { useLocal } from '../lib/store';
import { ItemSheet, type ItemTarget } from './ItemSheet';
import { SectionSheet, type SectionTarget } from './SectionSheet';

/** One shared empty list: a new {} on every read would make the page redraw forever. */
const NONE: Record<string, never> = {};

/**
 * The shop's menu as a diner sees it: sections, then dishes with photo, name and price. Tap a dish
 * to change it; "Order" switches a section to reorder mode with up and down buttons.
 */
export function Menu({ vendorId }: { vendorId: string }) {
  const menu = useLocal((s) => s.menus[vendorId] ?? null);
  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId) ?? null, (a, b) => a?.code === b?.code);
  const soldOut = useLocal((s) => s.availability[vendorId]?.unavailable ?? NONE);
  const backTomorrow = useLocal((s) => s.availability[vendorId]?.today ?? NONE);
  const [item, setItem] = useState<{ open: boolean; target: ItemTarget }>({ open: false, target: { seq: 0, item: null, categoryId: '' } });
  const [section, setSection] = useState<{ open: boolean; target: SectionTarget }>({ open: false, target: { seq: 0, category: null } });
  // The section whose dishes are being put in order, or 'sections' for the sections themselves.
  const [ordering, setOrdering] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  if (!menu) return <Skeleton className="h-72 w-full rounded-sheet" />;
  const categories = [...menu.categories].sort((a, b) => a.sort - b.sort);
  const current = categories.find((c) => c.id === picked) ?? categories[0] ?? null;
  const total = categories.reduce((n, c) => n + c.items.length, 0);
  const needle = query.trim().toLowerCase();

  const openSection = (category: MenuCategory | null) => setSection((s) => ({ open: true, target: { seq: s.target.seq + 1, category } }));
  const addDish = (categoryId = current?.id) => {
    if (!categoryId) return openSection(null);
    setItem((s) => ({ open: true, target: { seq: s.target.seq + 1, item: null, categoryId } }));
  };
  const editDish = (dish: MenuItem, categoryId: string) => setItem((s) => ({ open: true, target: { seq: s.target.seq + 1, item: dish, categoryId } }));

  const move = (ids: string[], index: number, by: -1 | 1, categoryId?: string) => {
    const next = [...ids];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to]!, next[index]!];
    void run(shopAdmin({ action: 'REORDER', categoryId, ids: next }));
  };

  // A search looks across every section; otherwise the picked section's dishes, in the order diners see them.
  const rows: Array<{ dish: MenuItem; categoryId: string; section: string }> = needle
    ? categories.flatMap((c) => c.items.filter((i) => i.name.toLowerCase().includes(needle)).map((dish) => ({ dish, categoryId: c.id, section: c.name })))
    : [...(current?.items ?? [])].sort((a, b) => a.sort - b.sort).map((dish) => ({ dish, categoryId: current!.id, section: current!.name }));
  const itemOrdering = !needle && current !== null && ordering === current.id;
  const sectionOrdering = ordering === 'sections';

  if (sectionOrdering) {
    return (
      <div className="mx-auto max-w-[720px] space-y-4">
        <header className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink md:text-[2.125rem]">Order sections</h1>
          <button type="button" onClick={() => openSection(null)} className="pressable inline-flex h-12 shrink-0 items-center justify-center rounded-[14px] bg-accent px-5 text-[0.9375rem] font-bold text-ink">
            + Add section
          </button>
        </header>
        <p className="text-[0.875rem] text-ink-3">What diners see. Changes show up right away. Move sections to change their order on the menu.</p>
        <ul className="space-y-3">
          {categories.map((c, ci) => (
            <li key={c.id} className="flex items-center gap-3 rounded-[20px] bg-surface p-3 shadow-card ring-1 ring-inset ring-line/70">
              <span className="flex shrink-0 flex-col gap-1">
                <button type="button" aria-label={`Move ${c.name} up`} disabled={ci === 0} onClick={() => move(categories.map((x) => x.id), ci, -1)} className="pressable grid h-9 w-9 place-items-center rounded-[10px] bg-surface text-ink ring-1 ring-inset ring-line-strong disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" aria-label={`Move ${c.name} down`} disabled={ci === categories.length - 1} onClick={() => move(categories.map((x) => x.id), ci, 1)} className="pressable grid h-9 w-9 place-items-center rounded-[10px] bg-surface text-ink ring-1 ring-inset ring-line-strong disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" />
                </button>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[1.0625rem] font-bold leading-tight text-ink">{c.name}</span>
                <span className="block text-[0.8125rem] text-ink-3">
                  {mealsOf(c).length ? `Shows under ${mealsOf(c).map((m) => MEAL_LABELS[m]).join(', ')}` : 'Shows under All only'} · {c.items.length} {c.items.length === 1 ? 'dish' : 'dishes'}
                </span>
              </span>
              <button type="button" onClick={() => openSection(c)} aria-label={`Edit section ${c.name}`} className="pressable inline-flex h-10 shrink-0 items-center rounded-[12px] bg-surface px-5 text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-line-strong">
                Edit
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setOrdering(null)} className="pressable inline-flex h-12 w-full items-center justify-center rounded-[14px] bg-ink text-[0.9375rem] font-bold text-white">
          Done ordering
        </button>
        <SectionSheet open={section.open} onClose={() => setSection((x) => ({ ...x, open: false }))} target={section.target} />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-5">
      <header className="flex items-center gap-3 md:items-end md:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {vendor && <Monogram code={vendor.code} tone="solid" className="md:hidden" />}
          <div className="min-w-0">
            <h1 className="font-display text-[1.75rem] font-bold leading-none tracking-tight text-ink md:text-[2.125rem]">Menu</h1>
            <p className="mt-1 text-[0.8125rem] text-ink-3">
              {total} {total === 1 ? 'dish' : 'dishes'}
              <span className="hidden md:inline"> in {categories.length} {categories.length === 1 ? 'section' : 'sections'} · changes go live on the app within a minute</span>
              <span className="md:hidden"> · tap a dish to edit</span>
            </p>
          </div>
        </div>
        <div className="ml-auto hidden items-center gap-3 md:flex">
          <SearchBox query={query} onQuery={setQuery} className="w-[266px]" />
          <button type="button" onClick={() => openSection(null)} className="pressable inline-flex h-12 shrink-0 items-center justify-center rounded-[14px] bg-surface px-5 text-[0.9375rem] font-bold text-ink ring-1 ring-inset ring-ink">+ Section</button>
          <button type="button" onClick={() => addDish()} className="pressable inline-flex h-12 shrink-0 items-center justify-center rounded-[14px] bg-accent px-5 text-[0.9375rem] font-bold text-ink">+ Add dish</button>
        </div>
      </header>
      <div className="flex gap-2.5 md:hidden">
        <SearchBox query={query} onQuery={setQuery} className="flex-1" />
        <button type="button" onClick={() => addDish()} className="pressable inline-flex h-12 shrink-0 items-center justify-center rounded-[14px] bg-accent px-5 text-[0.9375rem] font-bold text-ink">+ Dish</button>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-sheet bg-surface p-6 text-center shadow-card ring-1 ring-inset ring-line/70">
          <p className="text-base font-semibold text-ink">Your menu is empty</p>
          <p className="mt-1 text-sm text-ink-3">Start with a section like “Rolls” or “Drinks”, then add dishes to it.</p>
          <Button variant="accent" className="mt-4" onClick={() => openSection(null)} icon={<Plus className="h-5 w-5" />}>
            Add a section
          </Button>
        </div>
      ) : (
        <>
          <nav aria-label="Sections" className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
            {categories.map((c) => {
              const on = !needle && c.id === current?.id;
              return (
                <span key={c.id} className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPicked(c.id);
                    }}
                    aria-pressed={on}
                    className={cx(
                      'pressable h-11 shrink-0 rounded-full px-4 text-[0.9062rem] font-bold ring-1 ring-inset',
                      on ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong'
                    )}
                  >
                    {c.name} <span className={cx('ml-1 font-semibold', on ? 'text-white/60' : 'text-ink-3')}>{c.items.length}</span>
                  </button>
                </span>
              );
            })}
          </nav>

          <section className="overflow-hidden rounded-[20px] bg-surface shadow-card ring-1 ring-inset ring-line/70" aria-label={needle ? 'Search results' : current?.name}>
            <header className="flex items-center gap-2 border-b border-line/70 bg-surface-2/50 px-4 py-3 md:px-5">
              <h2 className="min-w-0 flex-1 truncate text-[0.75rem] font-bold uppercase tracking-wider text-ink-3">
                {needle ? `Search · ${rows.length} ${rows.length === 1 ? 'dish' : 'dishes'}` : `${current?.name} · ${rows.length} ${rows.length === 1 ? 'dish' : 'dishes'}`}
                {!needle && current && (
                  <span className="ml-2 hidden font-medium normal-case tracking-normal md:inline">
                    {mealsOf(current).length ? `shows under ${mealsOf(current).map((m) => MEAL_LABELS[m]).join(', ')}` : 'shows under All only'}
                  </span>
                )}
              </h2>
              {!needle && current && (
                <>
                  {rows.length > 1 && (
                    <Button size="sm" variant={itemOrdering ? 'accent' : 'quiet'} onClick={() => setOrdering(itemOrdering ? null : current.id)}>
                      {itemOrdering ? 'Done' : 'Order'}
                    </Button>
                  )}
                  <button type="button" onClick={() => openSection(current)} aria-label={`Edit section ${current.name}`} className="pressable grid h-9 w-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2">
                    <Pencil className="h-4 w-4" />
                  </button>
                </>
              )}
            </header>

            {rows.length > 0 && !itemOrdering && (
              <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_110px_120px_76px] gap-4 border-b border-line/60 px-5 py-2 text-[0.75rem] font-bold uppercase tracking-wider text-ink-3 md:grid">
                <span>Dish</span>
                <span>Price</span>
                <span>Stock</span>
                <span />
              </div>
            )}
            <ul className="divide-y divide-line/60">
              {rows.map(({ dish, categoryId, section: sectionName }, di) => {
                const out = Boolean(soldOut[dish.id]);
                const photo = thumbUrlOf(dish.imageUrl) ?? dish.imageUrl ?? null;
                return (
                  <li key={dish.id} className="flex items-center gap-3 px-4 py-3 md:gap-4 md:px-5">
                    {itemOrdering && current && (
                      <ReorderButtons label={dish.name} first={di === 0} last={di === rows.length - 1} onUp={() => move(rows.map((r) => r.dish.id), di, -1, current.id)} onDown={() => move(rows.map((r) => r.dish.id), di, 1, current.id)} />
                    )}
                    <button type="button" disabled={itemOrdering} onClick={() => editDish(dish, categoryId)} className="pressable flex min-w-0 flex-1 items-center gap-3.5 text-left md:grid md:grid-cols-[minmax(0,1fr)_110px] md:gap-4">
                      <span className="flex min-w-0 items-center gap-3.5">
                        <span className="grid h-[52px] w-[52px] shrink-0 place-items-center overflow-hidden rounded-[12px] bg-surface-2 text-center text-[0.75rem] font-bold leading-tight text-ink-3">
                          {photo ? <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <>Add<br />photo</>}
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <VegDot veg={dish.veg} size="sm" className="shrink-0" />
                            <span className={cx('text-[0.9688rem] font-bold leading-snug', out ? 'text-ink-3' : 'text-ink')}>{dish.name}</span>
                            {isFavourite(dish) && <span className="rounded-md bg-accent-tint px-2 py-0.5 text-[0.75rem] font-bold text-accent-ink">Fav</span>}
                          </span>
                          <span className="mt-0.5 block text-[0.8125rem] tabular-nums text-ink-3">
                            <span className="md:hidden">{formatPaise(dish.pricePaise)}</span>
                            {needle && <span className="md:ml-0 ml-2">{sectionName}</span>}
                          </span>
                        </span>
                      </span>
                      <span className="hidden md:block">
                        <span className="block text-[1.0625rem] font-bold tabular-nums text-ink">{formatPaise(dish.pricePaise)}</span>
                      </span>
                    </button>
                    {!itemOrdering && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!out}
                        aria-label={`${dish.name}: ${out ? 'sold out' : 'in stock'}`}
                        onClick={() => void run(setItemAvailable(vendorId, dish.id, out, true))}
                        className="pressable flex shrink-0 flex-col items-center gap-1 md:w-[120px] md:flex-row md:gap-2.5"
                      >
                        <span className={cx('relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors', out ? 'bg-line-strong' : 'bg-ready')}>
                          <span className={cx('absolute left-0 top-[3px] h-6 w-6 rounded-full bg-white shadow transition-transform', out ? 'translate-x-[3px]' : 'translate-x-[23px]')} />
                        </span>
                        <span className={cx('text-[0.7812rem] font-bold', out ? 'text-danger' : 'text-ready')}>{out ? (backTomorrow[dish.id] ? 'Sold out today' : 'Sold out') : 'In stock'}</span>
                      </button>
                    )}
                    {!itemOrdering && (
                      <button type="button" onClick={() => editDish(dish, categoryId)} aria-label={`Edit ${dish.name}`} className="pressable hidden h-10 w-[76px] shrink-0 items-center justify-center rounded-[10px] text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-line-strong md:flex">
                        Edit
                      </button>
                    )}
                  </li>
                );
              })}
              {rows.length === 0 && (
                <li className="px-5 py-8 text-center text-sm text-ink-3">{needle ? `No dish matches “${query.trim()}”.` : 'No dishes in this section yet.'}</li>
              )}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-line/70 px-4 py-3 text-[0.8125rem] text-ink-3 md:px-5">
              <span>
                {needle ? 'Clear the search to see a section.' : `${rows.length} ${rows.length === 1 ? 'dish' : 'dishes'} · “Order” changes their order on the app`}
              </span>
              {!needle && current && (
                <button type="button" onClick={() => addDish(current.id)} className="pressable hidden font-bold text-accent-ink md:inline">
                  + Add dish to {current.name}
                </button>
              )}
            </div>
          </section>

          <div className="flex flex-wrap gap-2 md:hidden">
            <Button variant="outline" onClick={() => openSection(null)} icon={<Plus className="h-5 w-5" />}>
              Add section
            </Button>
          </div>
          {categories.length > 1 && (
            <div className="flex">
              <Button variant="quiet" size="sm" onClick={() => setOrdering('sections')}>
                Order sections
              </Button>
            </div>
          )}
        </>
      )}

      <ItemSheet open={item.open} onClose={() => setItem((s) => ({ ...s, open: false }))} target={item.target} categories={categories} vendorId={vendorId} />
      <SectionSheet open={section.open} onClose={() => setSection((s) => ({ ...s, open: false }))} target={section.target} />
    </div>
  );
}

function SearchBox({ query, onQuery, className }: { query: string; onQuery: (q: string) => void; className?: string }) {
  return (
    <label className={cx('flex h-12 items-center gap-2 rounded-[14px] bg-surface px-3.5 ring-1 ring-inset ring-line-strong focus-within:ring-2 focus-within:ring-accent', className)}>
      <Search className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
      <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search dishes" aria-label="Search dishes" className="min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink outline-none placeholder:text-ink-3" />
    </label>
  );
}

function ReorderButtons({ label, first, last, onUp, onDown }: { label: string; first: boolean; last: boolean; onUp: () => void; onDown: () => void }) {
  const base = 'pressable grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-ink disabled:opacity-30';
  return (
    <span className="flex shrink-0 gap-1">
      <button type="button" className={base} disabled={first} onClick={onUp} aria-label={`Move ${label} up`}>
        <ArrowUp className="h-5 w-5" />
      </button>
      <button type="button" className={base} disabled={last} onClick={onDown} aria-label={`Move ${label} down`}>
        <ArrowDown className="h-5 w-5" />
      </button>
    </span>
  );
}
