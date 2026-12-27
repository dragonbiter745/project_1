import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Search, Store, UtensilsCrossed } from 'lucide-react';
import { isOpenAt, thumbUrlOf } from '@foodcourt/shared';
import { Button, Skeleton } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { cleanLabel, cx, prefersReducedMotion } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { SignInNudge } from '../auth/SignInNudge';
import { DishPhoto } from '../home/DishPhoto';
import { useNav, type ShopTarget } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';
import type { TableSession } from '../session/useTableSession';
import { LegalLinks } from '../ui/LegalLinks';
import { CourtShops } from './CourtShops';
import { ItemRow } from './ItemRow';
import { byPopularity } from './meals';
import { shelfDomId } from './Shelf';
import { tonesFor } from './tones';

const NONE_UNAVAILABLE: Record<string, boolean> = {};

interface MenuScreenProps {
  /** Null on the website: browsing needs no session. */
  session: TableSession | null;
  web?: boolean;
  /** Where Home sent the diner: a shop, a section to scroll to, or only dishes under a price. */
  target?: ShopTarget;
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** A shop's full menu, like the canvas (04): dark shop header, sticky section chips, then every section in order. */
const TITLE_BAR = 52;

export default function MenuScreen({ target }: MenuScreenProps) {
  const go = useNav((s) => s.go);
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const [vendorId, setVendorId] = useState(() => target?.vendorId ?? vendors[0]?.id ?? '');
  const [vegOnly, setVegOnly] = useState(false);
  const [active, setActive] = useState('');
  const railRef = useRef<HTMLElement>(null);

  // A signed-in diner's "Veg only by default" applies once, when their profile arrives.
  const prefersVeg = useLocal((s) => {
    const uid = useAuth.getState().user?.uid;
    return uid ? s.users[uid]?.prefs?.vegOnly === true : false;
  });
  const appliedVegPref = useRef(false);
  useEffect(() => {
    if (prefersVeg && !appliedVegPref.current) {
      appliedVegPref.current = true;
      setVegOnly(true);
    }
  }, [prefersVeg]);

  // Shops arrive after the first paint (catalog fetch); pick the first one once they do.
  useEffect(() => {
    if (vendors.length > 0 && !vendors.some((v) => v.id === vendorId)) setVendorId(vendors[0]!.id);
  }, [vendors, vendorId]);

  const vendor = vendors.find((v) => v.id === vendorId);
  const menu = useLocal((s) => s.menus[vendorId]);
  const unavailable = useLocal((s) => s.availability[vendorId]?.unavailable ?? NONE_UNAVAILABLE, jsonEqual);
  const popular = useLocal((s) => s.popular?.[vendorId], jsonEqual);
  const paused = vendor ? !vendor.acceptingOrders : false;
  const maintenance = useLocal((s) => s.config.flags.maintenance);

  const toneById = useMemo(() => {
    const cats = menu?.categories ?? [];
    const list = tonesFor(cats.map((c) => cleanLabel(c.name)));
    return new Map(cats.map((c, i) => [c.id, list[i]!]));
  }, [menu]);
  const sections = useMemo(
    () =>
      (menu?.categories ?? [])
        .map((cat) => ({ ...cat, items: cat.items.filter((i) => (!vegOnly || i.veg) && (!target?.underPaise || i.pricePaise <= target.underPaise)) }))
        .filter((cat) => cat.items.length > 0),
    [menu, vegOnly, target?.underPaise]
  );
  const dishCount = sections.reduce((n, c) => n + c.items.length, 0);
  const allVeg = Boolean(menu?.categories.length) && (menu?.categories ?? []).every((c) => c.items.every((i) => i.veg));
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const heroItem = useMemo(() => {
    const all = sections.flatMap((c) => c.items.map((item) => ({ id: item.id, item })));
    return byPopularity(all, popular).find((r) => r.item.imageUrl)?.item;
  }, [sections, popular]);
  const heroTone = toneById.get(sections[0]?.id ?? '') ?? [...toneById.values()][0];

  // The big shop name collapses into a slim bar at the top once it scrolls out of sight.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCollapsed(!e!.isIntersecting && e!.boundingClientRect.top < 0), { rootMargin: '-64px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [vendor?.id]);

  const jumpTo = (id: string) => {
    const el = document.getElementById(shelfDomId(id));
    if (!el) return;
    // The slim title bar is open by the time the page lands, so leave room for it whether or not it is open now.
    const offset = (railRef.current?.getBoundingClientRect().height ?? 0) + (collapsed ? 0 : TITLE_BAR) + 8;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  // Arriving from a Home tile or the price strip: scroll to that section once the menu is on screen.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!target?.section || !menu || scrolledTo.current === target.section) return;
    scrolledTo.current = target.section;
    requestAnimationFrame(() => jumpTo(target.section!));
  });

  // The chip for the section under the rail stays picked as you scroll.
  useEffect(() => {
    if (sections.length === 0) return;
    const els = sections.map((c) => document.getElementById(shelfDomId(c.id))).filter((e): e is HTMLElement => Boolean(e));
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id.replace(/^shelf-/, ''));
      },
      { rootMargin: '-90px 0px -65% 0px' }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);
  const current = active || sections[0]?.id || '';

  const chip = 'pressable h-11 shrink-0 rounded-full px-4 text-[14.5px] font-bold ring-1 ring-inset';

  return (
    <>
      <header className="bg-[rgb(var(--plum))] px-4 pb-5 pt-[max(14px,env(safe-area-inset-top))] text-[rgb(var(--plum-ink))]">
        <div className="relative mx-auto max-w-md md:max-w-5xl">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => go({ name: 'home' })} aria-label="Back to Home" className="pressable grid h-11 w-11 place-items-center rounded-2xl bg-white/10">
              <ChevronLeft className="h-6 w-6" strokeWidth={2.4} />
            </button>
            <button type="button" onClick={openSearch} aria-label="Search all shops" className="pressable relative z-10 grid h-11 w-11 place-items-center rounded-2xl bg-white/10">
              <Search className="h-5 w-5" strokeWidth={2.4} />
            </button>
          </div>
          {heroItem && heroTone && (
            <DishPhoto url={heroItem.imageUrl} tone={heroTone} className="absolute -right-10 top-2 h-[190px] w-[190px] rounded-full ring-4 ring-white/10" />
          )}
          {vendor ? (
            <div className="relative mt-5 max-w-[70%]">
              {vendor.logoUrl ? (
                <img src={thumbUrlOf(vendor.logoUrl) ?? vendor.logoUrl} alt="" width={52} height={52} className="h-[52px] w-[52px] rounded-full object-cover" />
              ) : (
                <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-white/15 text-[17px] font-extrabold">{vendor.code}</span>
              )}
              <h1 ref={titleRef} className="mt-3 font-display text-[40px] font-extrabold leading-none tracking-tight">{vendor.name}</h1>
              <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-bold">
                <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5', open ? 'bg-ready text-white' : 'bg-white/15')}>
                  <i className={cx('h-2 w-2 rounded-full', open ? 'bg-white' : 'bg-white/60')} />
                  {open ? `Open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `Opens ${clock(vendor.hours.open)}` : 'Closed now'}
                </span>
                {open && <span className="rounded-full bg-white/10 px-3 py-1.5">~{vendor.defaultPrepMin} min</span>}
                {allVeg && <span className="rounded-full bg-white/10 px-3 py-1.5">100% veg</span>}
                {menu && <span className="rounded-full bg-white/10 px-3 py-1.5">{dishCount} dishes</span>}
              </div>
            </div>
          ) : (
            <Skeleton className="mt-6 h-32 w-3/4 rounded-2xl bg-white/10" />
          )}
        </div>
      </header>

      <nav ref={railRef} aria-label="Sections" className="sticky top-0 z-header border-b border-line/80 bg-white/95 backdrop-blur-xl">
        <div className="overflow-hidden transition-[height] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none" style={{ height: collapsed ? TITLE_BAR : 0 }} aria-hidden={!collapsed}>
          <div className="mx-auto flex h-[52px] max-w-md items-center gap-2 px-3 md:max-w-5xl">
            <button type="button" tabIndex={collapsed ? 0 : -1} onClick={() => go({ name: 'home' })} aria-label="Home" className="pressable grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <ChevronLeft className="h-6 w-6" strokeWidth={2.4} />
            </button>
            <span className={cx('min-w-0 flex-1 truncate font-display text-[19px] font-extrabold tracking-tight transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]', collapsed ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0')}>{vendor?.name}</span>
            <button type="button" tabIndex={collapsed ? 0 : -1} onClick={openSearch} aria-label="Search dishes" className="pressable grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <Search className="h-5 w-5" strokeWidth={2.4} />
            </button>
          </div>
        </div>
        <div className="mx-auto flex max-w-md gap-2.5 overflow-x-auto px-4 py-3 md:max-w-5xl">
          {sections.map((c) => (
            <button key={c.id} type="button" aria-current={c.id === current ? 'true' : undefined} onClick={() => jumpTo(c.id)} className={cx(chip, c.id === current ? 'bg-ink text-white ring-ink' : 'bg-surface text-ink ring-line-strong')}>
              {cleanLabel(c.name)} <span className={c.id === current ? 'text-white/60' : 'text-ink-3'}>{c.items.length}</span>
            </button>
          ))}
          {menu && (
            <button type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)} className={cx(chip, vegOnly ? 'bg-ready-tint text-veg ring-veg/40' : 'bg-surface text-ink ring-line-strong')}>
              Veg only
            </button>
          )}
        </div>
      </nav>

      <main className="mx-auto max-w-md pb-48 md:max-w-5xl">
        <div className="px-4">
          {maintenance && (
            <div role="status" className="mt-4 rounded-card bg-danger-tint p-4 text-sm text-ink-2 ring-1 ring-inset ring-danger/20">
              <span className="font-semibold text-ink">Ordering is paused for a few minutes.</span> You can keep browsing; your cart is saved.
            </div>
          )}
          {paused && vendor && (
            <div role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-prep-tint px-3 py-2 text-[13px] text-ink-2">
              <Store className="h-4 w-4 shrink-0 text-prep" strokeWidth={2} />
              <p className="min-w-0 truncate">
                <span className="font-semibold text-ink">Not taking orders right now</span> · you can still browse
              </p>
            </div>
          )}
        </div>

        {!menu ? (
          <div className="px-4 pt-6" aria-busy="true" aria-label="Loading menu">
            <Skeleton className="mb-3 h-6 w-40" />
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="mb-2.5 h-[108px] w-full rounded-[20px]" />
            ))}
          </div>
        ) : sections.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-ink-3">
              <UtensilsCrossed className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <p className="mt-4 text-base font-semibold text-ink">No vegetarian dishes at {vendor?.name}</p>
            <p className="mt-1 text-sm text-ink-3">Turn off Veg to see everything on the menu.</p>
            <Button variant="outline" className="mt-5" onClick={() => setVegOnly(false)}>
              Show all dishes
            </Button>
          </div>
        ) : (
          sections.map((cat, si) => {
            const tone = toneById.get(cat.id)!;
            const label = cleanLabel(cat.name);
            return (
              <section key={cat.id} id={shelfDomId(cat.id)} aria-labelledby={`${shelfDomId(cat.id)}-h`} className="px-4 pt-6">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2 id={`${shelfDomId(cat.id)}-h`} className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-ink">
                    {label}
                  </h2>
                  <span className="shrink-0 text-[13px] text-ink-3">{cat.items.length} {cat.items.length === 1 ? 'dish' : 'dishes'}</span>
                </div>
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {byPopularity(cat.items, popular).map((item) => (
                    <ItemRow key={item.id} item={item} vendorId={vendorId} soldOut={Boolean(unavailable[item.id])} paused={paused} tone={tone} section={label} />
                  ))}
                </ul>
                {si === 0 && <SignInNudge place="menu" className="mt-5" />}
              </section>
            );
          })
        )}

        {vendors.length > 1 && <CourtShops vendors={vendors} activeId={vendorId} onPick={(id) => id !== vendorId && setVendorId(id)} />}
        <LegalLinks className="mt-10 px-4" />
      </main>
    </>
  );
}
