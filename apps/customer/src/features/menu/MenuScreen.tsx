import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Search, Store, UserRound, UtensilsCrossed } from 'lucide-react';
import { formatDailyCustomerNo, placeName } from '@foodcourt/shared';
import { LegalLinks } from '../ui/LegalLinks';
import { useAuth } from '../../lib/authStore';
import { cleanLabel, cx, prefersReducedMotion } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { Avatar } from '../account/Avatar';
import { useProfile } from '../auth/profileStore';
import { SignInNudge } from '../auth/SignInNudge';
import { openSearch } from '../search/SearchHost';
import type { ShopTarget } from '../nav/navStore';
import { LANDING_URL } from '../session/orderMode';
import type { TableSession } from '../session/useTableSession';
import { useUi } from '../ui/uiStore';
import { ProductCard } from './ProductCard';
import { CategoryStrip, Shelf, shelfDomId } from './Shelf';
import { ShopSwitcher } from './ShopSwitcher';
import { CourtShops } from './CourtShops';
import { ShopHero } from './ShopHero';
import { tonesFor, toneStyle } from './tones';
import { MealBar } from './MealBar';
import { TABS, byPopularity, shelvesForTab, type TabKey } from './meals';
import { BrandMark, Button, Skeleton, VegDot } from '@foodcourt/ui';

const NONE_UNAVAILABLE: Record<string, boolean> = {};
let entrancePlayed = false;

interface MenuScreenProps {
  /** Null on the website: browsing needs no session. */
  session: TableSession | null;
  /** The website: the header shows the court instead of a table, and links to the landing page. */
  web?: boolean;
  /** Where Home sent the diner: a shop, a section to scroll to, or only dishes under a price. */
  target?: ShopTarget;
}

export default function MenuScreen({ session, web, target }: MenuScreenProps) {
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const [vendorId, setVendorId] = useState(() => target?.vendorId ?? vendors[0]?.id ?? '');
  const [vegOnly, setVegOnly] = useState(false);
  const [mealKey, setMealKey] = useState<TabKey | null>(null);
  /** After the first tab pick, shelves crossfade instead of replaying the page entrance. */
  const [tabbed, setTabbed] = useState(false);
  const [playEntrance] = useState(() => !entrancePlayed);
  const identityRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    entrancePlayed = true;
  }, []);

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
  const paused = vendor ? !vendor.acceptingOrders : false;
  const maintenance = useLocal((s) => s.config.flags.maintenance);

  const popular = useLocal((s) => s.popular?.[vendorId], jsonEqual);
  const sections = useMemo(
    () =>
      menu
        ? menu.categories
            .map((cat) => ({
              ...cat,
              items: cat.items.filter((i) => (!vegOnly || i.veg) && (!target?.underPaise || i.pricePaise <= target.underPaise)),
            }))
            .filter((cat) => cat.items.length > 0)
        : [],
    [menu, vegOnly, target?.underPaise]
  );
  // Colours come from the full menu so a section keeps its colour when the Veg filter hides others.
  const toneById = useMemo(() => {
    const cats = menu?.categories ?? [];
    const list = tonesFor(cats.map((c) => cleanLabel(c.name)));
    return new Map(cats.map((c, i) => [c.id, list[i]!]));
  }, [menu]);
  const meal = TABS.find((m) => m.key === mealKey);
  // No box picked: every dish, most ordered first. A box picked: that meal's sections, each most ordered first.
  const ranked = useMemo(
    () => byPopularity(sections.flatMap((cat) => cat.items.map((item) => ({ id: item.id, item, cat }))), popular),
    [sections, popular]
  );
  // The shelves: every section, or the picked meal's sections; each shelf most ordered first.
  const shelves = useMemo(
    () => (meal ? shelvesForTab(sections, meal.key) : sections).map((cat) => ({ ...cat, items: byPopularity(cat.items, popular) })),
    [sections, meal, popular]
  );
  const topPicks = useMemo(() => {
    const ids = new Set(shelves.map((c) => c.id));
    return ranked.filter((r) => ids.has(r.cat.id)).slice(0, 12);
  }, [ranked, shelves]);
  const tiles = useMemo(
    () => shelves.map((cat) => ({ id: cat.id, label: cleanLabel(cat.name), tone: toneById.get(cat.id)!, imageUrl: cat.items.find((i) => i.imageUrl)?.imageUrl })),
    [shelves, toneById]
  );
  // Each meal tab shows its most ordered dish that has a photo, from the meal's best-matching section.
  const mealPhotos = useMemo(() => {
    const out: Partial<Record<TabKey, string>> = {};
    for (const t of TABS) {
      const shelves = shelvesForTab(menu?.categories ?? [], t.key);
      // Favourites: the most ordered favourite overall; a meal: the top dish of its best-matching section.
      const pool = t.key === 'favourites' ? shelves.flatMap((c) => c.items) : (shelves[0]?.items ?? []);
      const url = byPopularity(pool, popular).find((i) => i.imageUrl)?.imageUrl ?? shelves.flatMap((c) => c.items).find((i) => i.imageUrl)?.imageUrl;
      if (url) out[t.key] = url;
    }
    return out;
  }, [menu, popular]);
  // The All tab tiles the four most ordered dishes that have photos.
  const allPhotos = useMemo(() => ranked.flatMap(({ item }) => (item.imageUrl ? [item.imageUrl] : [])).slice(0, 4), [ranked]);
  const dishCount = useMemo(() => shelves.reduce((n, c) => n + c.items.length, 0), [shelves]);

  /** Scrolls a shelf to just under the pinned meal boxes. */
  const jumpTo = (id: string) => {
    const el = document.getElementById(shelfDomId(id));
    if (!el) return;
    const offset = (headerRef.current?.getBoundingClientRect().height ?? 0) + 4;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  /** Keep the boxes pinned if they already are, so the list starts right under them. */
  const toListTop = () => {
    const pinnedAt = identityRef.current?.offsetHeight ?? 0;
    if (window.scrollY > pinnedAt) window.scrollTo({ top: pinnedAt, behavior: 'instant' });
  };
  const pickMeal = (key: TabKey | null) => {
    setMealKey(key);
    setTabbed(true);
    toListTop();
  };

  const switchVendor = (id: string) => {
    if (id === vendorId) return;
    setVendorId(id);
    toListTop();
  };

  // Arriving from a Home tile: scroll to that section once the menu is on screen.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!target?.section || !menu || scrolledTo.current === target.section) return;
    scrolledTo.current = target.section;
    requestAnimationFrame(() => jumpTo(target.section!));
  });

  return (
    <>
      {/* Everything above the sticky header is measured as one block for the pin-on-switch logic. */}
      <div ref={identityRef}>
        <ShopHero vendor={vendor} menu={menu} top={<IdentityRow session={session} web={web} onSearch={openSearch} />} />
      </div>

      <header
        ref={headerRef}
        className="menu-rail sticky top-0 z-header bg-white/95 pt-2 backdrop-blur-xl backdrop-saturate-150"
      >
        {vendors.length > 1 && (
          <div className="mx-auto max-w-5xl px-4 pb-3">
            <ShopSwitcher vendors={vendors} activeId={vendorId} onChange={switchVendor} />
          </div>
        )}
        <MealBar selected={mealKey} onSelect={pickMeal} photos={mealPhotos} allPhotos={allPhotos} />
      </header>

      <main className="mx-auto max-w-5xl pb-44">
        <div className="px-4">
          {maintenance && (
            <div role="status" className="mt-4 rounded-card bg-danger-tint p-4 text-sm text-ink-2 ring-1 ring-inset ring-danger/20">
              <span className="font-semibold text-ink">Ordering is paused for a few minutes.</span> You can keep browsing; your
              cart is saved.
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

        {menu && (
          <div className="mt-4 flex items-center justify-between gap-3 px-4">
            <p className="text-[13px] font-semibold text-ink-3">
              {meal ? meal.label : 'All meals'} · {dishCount} {dishCount === 1 ? 'dish' : 'dishes'}
            </p>
            <button
              type="button"
              aria-pressed={vegOnly}
              onClick={() => setVegOnly((v) => !v)}
              className={cx(
                'pressable inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset',
                vegOnly ? 'bg-ready-tint text-veg ring-veg/40' : 'bg-surface text-ink-2 ring-line'
              )}
            >
              <VegDot veg size="sm" />
              Veg only
            </button>
          </div>
        )}

        <CourtShops vendors={vendors} activeId={vendorId} onPick={switchVendor} />

        {!menu ? (
          <div className="px-4">
            <MenuSkeleton />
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
        ) : shelves.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-base font-semibold text-ink">
              {meal?.key === 'favourites' ? `${vendor?.name ?? 'This shop'} hasn't picked everyone's favourites yet` : `No ${meal?.label.toLowerCase()} dishes at ${vendor?.name}`}
            </p>
            <Button variant="outline" className="mt-5" onClick={() => pickMeal(null)}>
              Show all dishes
            </Button>
          </div>
        ) : (
          <div key={mealKey ?? 'all'} className={cx(playEntrance && !tabbed ? 'enter-up' : 'tab-swap')}>
            {shelves.length > 1 && <CategoryStrip tiles={tiles} onPick={jumpTo} />}
            <Shelf id="most-ordered" title={!meal ? 'Most ordered' : meal.key === 'favourites' ? "Everyone's favourites" : `Top ${meal.label.toLowerCase()} picks`} note={meal?.key === 'favourites' ? 'The ones everyone keeps coming back for' : 'What students here order most'} tone={meal?.tone ?? toneById.get(topPicks[0]!.cat.id)!}>
              {topPicks.map(({ item, cat }, i) => (
                <ProductCard
                  key={item.id}
                  item={item}
                  vendorId={vendorId}
                  soldOut={Boolean(unavailable[item.id])}
                  paused={paused}
                  tone={toneById.get(cat.id)!}
                  section={cleanLabel(cat.name)}
                  badge={i < 3 ? 'Bestseller' : undefined}
                />
              ))}
            </Shelf>
            <div className="px-4">
              <SignInNudge place="menu" className="mt-6" />
            </div>
            {shelves.map((cat) => {
              const tone = toneById.get(cat.id)!;
              const label = cleanLabel(cat.name);
              return (
                <Shelf key={cat.id} id={cat.id} title={label} note={`${cat.items.length} ${cat.items.length === 1 ? 'dish' : 'dishes'}`} tone={tone}>
                  {cat.items.map((item) => (
                    <ProductCard
                      key={item.id}
                      item={item}
                      vendorId={vendorId}
                      soldOut={Boolean(unavailable[item.id])}
                      paused={paused}
                      tone={tone}
                      section={label}
                    />
                  ))}
                </Shelf>
              );
            })}
          </div>
        )}
        <LegalLinks className="mt-10 px-4" />
      </main>

    </>
  );
}

interface IdentityRowProps {
  session: TableSession | null;
  web?: boolean;
  onSearch: () => void;
}

function IdentityRow({ session, web, onSearch }: IdentityRowProps) {
  const profile = useProfile((s) => s.profile);
  const user = useAuth((s) => s.user);
  const show = useUi((s) => s.show);
  const showLogin = useUi((s) => s.showLogin);
  const member = Boolean(user?.member);
  const name = (member ? profile?.name || user?.name : null) ?? session?.displayName ?? 'Guest';
  const unread = useLocal((s) => Object.values(s.inbox).filter((m) => m.uid === user?.uid && !m.readAt).length);
  return (
    <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 pl-4 pr-2 pt-1">
      {web ? (
        <div className="min-w-0">
          <a href={LANDING_URL} className="block" aria-label="Qrave, home">
            {/* This app is light-only (color-scheme: light), so it always uses the dark-ink wordmark. */}
            <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="block h-7 w-auto select-none" draggable={false} />
          </a>
          
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark size="sm" className="h-9 w-9" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold tracking-tight text-ink">{name}</p>
            {session && (
              <p className="text-sm tabular-nums text-ink-3">
                {formatDailyCustomerNo(session.dailyNo)} · {placeName(session)}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={onSearch} aria-label="Search all shops" className="pressable grid h-10 w-10 place-items-center rounded-full bg-white text-ink ring-1 ring-inset ring-line">
          <Search className="h-[18px] w-[18px]" strokeWidth={2.25} />
        </button>
        {!member && (
          <Button variant="quiet" size="sm" onClick={() => showLogin()}>
            Sign in
          </Button>
        )}
        <button
          type="button"
          onClick={() => show('account')}
          aria-label="Your account"
          className="pressable grid h-11 w-11 shrink-0 place-items-center"
        >
          {member ? (
            <span className="relative">
              <Avatar name={name} photoURL={user?.photoURL} size={36} />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-accent ring-2 ring-bg" aria-label={`${unread} new ${unread === 1 ? 'message' : 'messages'}`} />
              )}
            </span>
          ) : (
            <span className="grid h-9 w-9 place-items-center rounded-full bg-white/80 text-[#4a1405]">
              <UserRound className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

function MenuSkeleton() {
  return (
    <div className="pt-6" aria-busy="true" aria-label="Loading menu">
      <Skeleton className="mb-3 h-5 w-40" />
      <div className="divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-inset ring-line/70">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-4">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-11 w-[108px] rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
