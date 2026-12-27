import { useMemo, useState } from 'react';
import { ArrowRight, Receipt, Search, UserRound } from 'lucide-react';
import { MEAL_KEYS, MEAL_LABELS, formatPaise, isOpenAt, isSpecialLive, thumbUrlOf, type MealKey, type MenuCategory, type MenuItem, type Order, type Vendor } from '@foodcourt/shared';
import { VegDot } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { cleanLabel, cx, pluralize } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { DishPhoto } from './DishPhoto';
import { Avatar } from '../account/Avatar';
import { useProfile } from '../auth/profileStore';
import { useCart } from '../cart/cartStore';
import { planReorder } from '../history/reorder';
import { CourtShops } from '../menu/CourtShops';
import { openDish } from '../menu/dishStore';
import { buzz, flyToCart } from '../menu/flyToCart';
import { byPopularity, shelvesForTab, type TabKey } from '../menu/meals';
import { tonesFor, type Tone } from '../menu/tones';
import { useNav } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';
import { LegalLinks } from '../ui/LegalLinks';
import { LANDING_URL } from '../session/orderMode';
import { useUi } from '../ui/uiStore';

/** Which meal the court is serving now (India time): the tab that opens first, tagged NOW. */
export function mealNow(date = new Date()): MealKey {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(date)) % 24;
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 19 ? 'snacks' : 'dinner';
}

const clock = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** A line like "Idli & Breakfast, Dosa & Rice" from the sections a meal shows. */
const heroTitle = (cats: MenuCategory[]): string => {
  const names = cats.slice(0, 3).map((c) => cleanLabel(c.name));
  if (names.length === 0) return 'Fresh from the kitchen';
  if (names.length === 1) return names[0]!;
  // "Rice & Biryani, Roti & Poori": names that already hold an "&" are only comma-joined.
  return names.some((n) => n.includes('&')) ? names.slice(0, 2).join(', ') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
};

const when = (ms: number): string => {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(ms).toLocaleDateString('en-IN', { weekday: 'long' });
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const TILE_COLOURS = ['--tile-1', '--tile-2', '--tile-3', '--tile-4', '--tile-5', '--tile-6'] as const;
const photoOf = (items: MenuItem[], skip = 0): string | undefined => items.filter((i) => i.imageUrl).at(skip)?.imageUrl;
const thumb = (url: string | undefined): string | undefined => (url ? (thumbUrlOf(url) ?? url) : undefined);

const NONE: Record<string, boolean> = {};

export function HomeScreen() {
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const vendor = vendors[0];
  const menu = useLocal((s) => (vendor ? s.menus[vendor.id] : undefined));
  const popular = useLocal((s) => (vendor ? s.popular?.[vendor.id] : undefined), jsonEqual);
  const unavailable = useLocal((s) => (vendor ? s.availability[vendor.id]?.unavailable : undefined) ?? NONE, jsonEqual);
  const go = useNav((s) => s.go);
  const now = useMemo(() => mealNow(), []);
  const [tab, setTab] = useState<TabKey>(now);
  const [vegOnly, setVegOnly] = useState(false);

  const categories = useMemo(
    () => (menu?.categories ?? []).map((c) => ({ ...c, items: vegOnly ? c.items.filter((i) => i.veg) : c.items })).filter((c) => c.items.length > 0),
    [menu, vegOnly]
  );
  const tones = useMemo(() => {
    const list = tonesFor((menu?.categories ?? []).map((c) => cleanLabel(c.name)));
    return new Map((menu?.categories ?? []).map((c, i) => [c.id, list[i]!]));
  }, [menu]);
  const shelves = useMemo(() => shelvesForTab(categories, tab), [categories, tab]);
  const picks = useMemo(
    () => {
      const seen = new Set<string>();
      const all = shelves.flatMap((c) => c.items.map((item) => ({ id: item.id, item, cat: c }))).filter((r) => !seen.has(r.id) && seen.add(r.id));
      return byPopularity(all, popular).slice(0, 6);
    },
    [shelves, popular]
  );
  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const open = vendor && !maintenance ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  const allVeg = allItems.length > 0 && allItems.every((i) => i.veg);

  return (
    <div className="mx-auto max-w-md pb-48 md:max-w-6xl">
      <TopBar />
      <button
        type="button"
        onClick={openSearch}
        className="pressable mx-4 mb-3 mt-1 flex h-[52px] w-[calc(100%-2rem)] items-center gap-2.5 rounded-2xl border-[1.5px] border-ink bg-surface px-4 text-left shadow-[0_3px_0_rgb(var(--ink))] lg:hidden"
      >
        <Search className="h-5 w-5 text-ink" strokeWidth={2.4} />
        <span className="text-[15px] text-ink-3">Search “masala dosa”, “boba”, “waffle”</span>
      </button>

      {maintenance && (
        <p role="status" className="mx-4 mb-3 rounded-[16px] bg-danger-tint px-4 py-3 text-[14px] leading-snug text-ink ring-1 ring-inset ring-danger/20">
          <b>Ordering is paused for now.</b> You can keep browsing; your cart is saved.
        </p>
      )}

      <Hero vendor={vendor} meal={tab} cats={shelves} bubbles={picks.slice(0, 2).map((p) => ({ url: p.item.imageUrl, tone: tones.get(p.cat.id)! }))} dishCount={allItems.length} allVeg={allVeg} open={open} paused={maintenance} />

      {vendor && <SpecialCard vendor={vendor} menu={menu} soldOut={unavailable} tones={tones} />}

      <MealTabs now={now} value={tab} onChange={setTab} />
      <OrderAgain vendor={vendor} />

      {categories.length > 0 && vendor && <Craving cats={categories} tones={tones} vendorId={vendor.id} />}

      <CourtShops vendors={vendors} activeId={vendor?.id ?? ''} onPick={(id) => go({ name: 'shop', vendorId: id })} />

      {vendor && picks.length > 0 && (
        <section className="mt-[26px] px-4" aria-labelledby="home-picks">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="home-picks" className="font-display text-[22px] font-extrabold leading-tight text-ink">
                {tab === 'favourites' ? "Everyone's favourites" : `${MEAL_LABELS[tab]} picks`}
              </h2>
              <p className="mt-0.5 text-[13px] text-ink-3">Ranked by what students here order most</p>
            </div>
            <button
              type="button"
              aria-pressed={vegOnly}
              onClick={() => setVegOnly((v) => !v)}
              className={cx(
                'pressable inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold',
                vegOnly ? 'bg-ready-tint text-ready ring-1 ring-inset ring-veg' : 'bg-ready-tint text-ready'
              )}
            >
              <VegDot veg size="sm" />
              {allVeg ? '100% veg' : 'Veg only'}
            </button>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {picks.map(({ item, cat }, i) => (
              <PickCard key={item.id} item={item} vendor={vendor} rank={i < 3 ? `#${i + 1} popular` : undefined} soldOut={Boolean(unavailable[item.id])} section={cleanLabel(cat.name)} tone={tones.get(cat.id)!} />
            ))}
          </ul>
        </section>
      )}

      {vendor && <Budget cats={categories} tones={tones} vendorId={vendor.id} />}

      <LegalLinks className="mt-10 px-4" />
    </div>
  );
}

function TopBar() {
  const user = useAuth((s) => s.user);
  const profile = useProfile((s) => s.profile);
  const showHub = useUi((s) => s.showHub);
  const showLogin = useUi((s) => s.showLogin);
  const member = Boolean(user?.member);
  const name = (member ? profile?.name || user?.name : null) ?? 'Guest';
  const unread = useLocal((s) => Object.values(s.inbox).filter((m) => m.uid === user?.uid && !m.readAt).length);
  return (
    <div className="flex items-center justify-between px-4 pb-2 pt-3.5 lg:hidden">
      <a href={LANDING_URL} aria-label="Qrave, home">
        <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="block h-[26px] w-auto select-none" draggable={false} />
      </a>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => showHub()} className="pressable flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink">
          <Receipt className="h-3.5 w-3.5 text-[#C2410C]" strokeWidth={2.4} />
          Your orders
        </button>
        {!member && (
          <button type="button" onClick={() => showLogin()} className="pressable h-9 rounded-full bg-[rgb(var(--plum))] px-3.5 text-[13px] font-bold text-[#FFD9B8]">
            Sign in
          </button>
        )}
        <button type="button" onClick={() => showHub()} aria-label="Your account" className="pressable relative">
          {member ? (
            <Avatar name={name} photoURL={user?.photoURL} size={40} />
          ) : (
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[rgb(var(--plum))] text-[#FFD9B8]">
              <UserRound className="h-5 w-5" strokeWidth={2} />
            </span>
          )}
          {unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-accent ring-2 ring-bg" aria-label={`${unread} new ${unread === 1 ? 'message' : 'messages'}`} />}
        </button>
      </div>
    </div>
  );
}

interface HeroProps {
  vendor: Vendor | undefined;
  meal: TabKey;
  cats: MenuCategory[];
  bubbles: Array<{ url?: string; tone: Tone }>;
  dishCount: number;
  allVeg: boolean;
  open: boolean;
  /** The whole court has paused ordering. */
  paused: boolean;
}

function Hero({ vendor, meal, cats, bubbles, dishCount, allVeg, open, paused }: HeroProps) {
  const [a, b] = bubbles;
  return (
    <section aria-label="Now serving" className="relative mx-4 overflow-hidden rounded-3xl bg-[rgb(var(--plum))] px-[18px] pb-4 pt-[18px] text-[rgb(var(--plum-ink))]">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#FFB27A]">
        <span className={cx('h-2 w-2 rounded-full', open ? 'bg-[#3DDC84] shadow-[0_0_0_4px_rgba(61,220,132,0.2)]' : 'bg-[#FFB27A]')} aria-hidden />
        {open ? 'Now serving' : 'Menu'} · {meal === 'favourites' ? "Everyone's fav" : MEAL_LABELS[meal]}
      </p>
      <h1 className={cx('mt-2.5 line-clamp-3 max-w-[220px] font-display font-extrabold leading-[0.95] tracking-[-0.02em]', heroTitle(cats).length > 24 ? 'text-[32px]' : 'text-[40px]')}>{heroTitle(cats)}</h1>
      {vendor && (
        <p className="mt-2.5 max-w-[200px] text-sm leading-[1.4] text-[#E9D6CC]">
          {vendor.name} is {paused ? 'not taking orders right now' : open ? `open till ${clock(vendor.hours.close)}` : vendor.acceptingOrders ? `opening at ${clock(vendor.hours.open)}` : 'not taking orders right now'} · {pluralize(dishCount, 'dish', 'dishes')}
          {allVeg ? ', 100% veg' : ''} · collect at the counter
        </p>
      )}
      <div className="absolute -right-[26px] top-[22px] h-[170px] w-[170px]" aria-hidden>
        {a && <DishPhoto url={a.url} tone={a.tone} className="absolute right-[30px] top-0 h-[118px] w-[118px] -rotate-6 rounded-full border-4 border-[rgb(var(--plum))]" />}
        {b && <DishPhoto url={b.url} tone={b.tone} className="absolute right-0 top-[86px] h-[92px] w-[92px] rounded-full border-4 border-[rgb(var(--plum))]" />}
      </div>
      <div className="mt-4 flex gap-2">
        {vendor && open && <span className="flex h-[30px] items-center rounded-full bg-white/10 px-3 text-[13px] font-semibold">Ready in ~{vendor.defaultPrepMin} min</span>}
        <span className="flex h-[30px] items-center rounded-full bg-white/10 px-3 text-[13px] font-semibold">Pickup at counter</span>
      </div>
    </section>
  );
}

function MealTabs({ now, value, onChange }: { now: MealKey; value: TabKey; onChange: (t: TabKey) => void }) {
  const pill = (on: boolean) =>
    cx('pressable flex h-11 shrink-0 items-center rounded-full border-[1.5px] px-4 text-sm font-bold', on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink');
  return (
    <div role="tablist" aria-label="Meal" className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {MEAL_KEYS.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={pill(value === k)}>
          {MEAL_LABELS[k]}
          {k === now && <span className="ml-1.5 rounded-full bg-[#3DDC84] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0B3D1F]">NOW</span>}
        </button>
      ))}
      <button type="button" role="tab" aria-selected={value === 'favourites'} onClick={() => onChange('favourites')} className={pill(value === 'favourites')}>
        Everyone's fav
      </button>
    </div>
  );
}

/** A signed-in diner's last orders, and one tap to put the latest back in the cart. */
function OrderAgain({ vendor }: { vendor: Vendor | undefined }) {
  const user = useAuth((s) => s.user);
  const profile = useProfile((s) => s.profile);
  const showHub = useUi((s) => s.showHub);
  const show = useUi((s) => s.show);
  const orders = useLocal((s) => s.orders, jsonEqual);
  const state = useLocal((s) => s);
  const menus = useLocal((s) => s.menus);
  const mine = useMemo(
    () =>
      Object.values(orders)
        .filter((o: Order) => o.uid === user?.uid && o.items.length > 0 && (o.status === 'COMPLETED' || o.status === 'PAID' || o.status === 'PARTIALLY_REFUNDED'))
        .sort((x, y) => y.createdAt - x.createdAt)
        .slice(0, 2),
    [orders, user?.uid]
  );
  if (!user?.member || mine.length === 0 || !vendor) return null;
  const first = (profile?.name || user.name || '').trim().split(/\s+/)[0];
  const latest = mine[0]!;
  const imageOf = (o: Order) => {
    const id = o.items[0]!.itemId;
    return thumb(menus[o.items[0]!.vendorId]?.categories.flatMap((c) => c.items).find((i) => i.id === id)?.imageUrl);
  };
  const repeat = () => {
    const plan = planReorder(latest, state);
    if (plan.lines.length === 0) return;
    useCart.getState().addMany(plan.lines);
    show('cart');
  };
  return (
    <section className="px-4 pt-[18px]" aria-labelledby="home-again">
      <div className="flex items-baseline justify-between">
        <h2 id="home-again" className="font-display text-[22px] font-extrabold text-ink">
          Order again{first ? `, ${first}` : ''}
        </h2>
        <button type="button" onClick={() => showHub()} className="text-[13px] font-bold text-[#C2410C]">
          History
        </button>
      </div>
      <ul className="mt-2.5 flex gap-2.5">
        {mine.map((o) => {
          const img = imageOf(o);
          const names = o.items.slice(0, 2).map((i) => i.name).join(' + ');
          return (
            <li key={o.id} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-line bg-surface p-2">
              {img ? <img src={img} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <span className="h-12 w-12 rounded-xl bg-surface-2" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13px] font-bold leading-tight text-ink">{names}</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  {when(o.createdAt)} · {formatPaise(o.totals.totalPaise)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={repeat}
        className="pressable mt-2.5 h-11 w-full rounded-[14px] border-[1.5px] border-dashed border-[#C2410C] bg-accent-tint text-sm font-bold text-accent-ink"
      >
        Repeat {when(latest.createdAt).toLowerCase()}'s order · {pluralize(latest.items.reduce((n, i) => n + i.qty, 0), 'item')} · {formatPaise(latest.totals.totalPaise)}
      </button>
    </section>
  );
}

/** "What are you craving?": the shop's sections as a coloured grid, biggest first. */
function Craving({ cats, tones, vendorId }: { cats: MenuCategory[]; tones: Map<string, Tone>; vendorId: string }) {
  const go = useNav((s) => s.go);
  const ranked = [...cats].sort((a, b) => b.items.length - a.items.length);
  const [big, ...rest] = ranked;
  const small = rest.slice(0, 5);
  const wide = rest[5];
  const cheapest = (c: MenuCategory) => Math.min(...c.items.map((i) => i.pricePaise));
  const dishes = (c: MenuCategory) => pluralize(c.items.length, 'dish', 'dishes');
  const open = (c: MenuCategory) => go({ name: 'category', vendorId, section: c.id });
  const under = cats.some((c) => c.items.some((i) => i.pricePaise <= 5000));
  if (!big) return null;
  return (
    <section className="px-4 pt-6" aria-labelledby="home-craving">
      <h2 id="home-craving" className="font-display text-[22px] font-extrabold text-ink">
        What are you craving?
      </h2>
      <div className="mt-3 grid auto-rows-[104px] grid-cols-3 gap-2">
        <button type="button" onClick={() => open(big)} className="pressable relative col-span-2 row-span-2 flex flex-col items-start justify-start overflow-hidden rounded-[20px] p-3.5 text-left" style={{ background: 'rgb(var(--tile-1))' }}>
          <span className="relative z-[1] block font-display text-2xl font-extrabold leading-none text-[#3B1A06]">{cleanLabel(big.name)}</span>
          <span className="relative z-[1] mt-1.5 block text-xs font-semibold text-[#7A3A12]">
            {dishes(big)} · from {formatPaise(cheapest(big))}
          </span>
          <DishPhoto url={photoOf(big.items)} tone={tones.get(big.id)!} className="absolute -bottom-3.5 -right-[18px] h-[150px] w-[170px] rounded-full border-[5px] border-bg" />
        </button>
        {small.map((c, i) => (
          <button key={c.id} type="button" onClick={() => open(c)} className="pressable relative flex flex-col items-start justify-start overflow-hidden rounded-[20px] p-2.5 text-left" style={{ background: `rgb(var(${TILE_COLOURS[(i + 1) % TILE_COLOURS.length]}))` }}>
            <span className="relative z-[1] block text-sm font-extrabold leading-[1.1] text-ink">{cleanLabel(c.name)}</span>
            <DishPhoto url={photoOf(c.items)} tone={tones.get(c.id)!} className="absolute -bottom-3 -right-2.5 h-[70px] w-[70px] rounded-full" />
          </button>
        ))}
        {wide && (
          <button type="button" onClick={() => open(wide)} className="pressable relative col-span-2 flex flex-col items-start justify-start overflow-hidden rounded-[20px] bg-[rgb(var(--plum))] px-3.5 py-3 text-left text-[rgb(var(--plum-ink))]">
            <span className="block text-[15px] font-extrabold">{cleanLabel(wide.name)}</span>
            <span className="mt-[3px] block text-xs text-[#E9D6CC]">
              {dishes(wide)} · from {formatPaise(cheapest(wide))}
            </span>
            <DishPhoto url={photoOf(wide.items)} tone={tones.get(wide.id)!} className="absolute -bottom-4 right-14 h-[76px] w-[76px] rounded-full border-[3px] border-[rgb(var(--plum))]" />
            <DishPhoto url={photoOf(wide.items, 1)} tone={tones.get(wide.id)!} className="absolute -right-2 top-2 h-[72px] w-[72px] rounded-full border-[3px] border-[rgb(var(--plum))]" />
          </button>
        )}
        {under && (
          <button type="button" onClick={() => go({ name: 'shop', vendorId, underPaise: 5000 })} className="pressable flex flex-col justify-between rounded-[20px] bg-accent p-2.5 text-left text-ink">
            <span className="text-xs font-bold">Budget</span>
            <span className="font-display text-[28px] font-extrabold leading-[0.9]">
              Under
              <br />
              ₹50
            </span>
          </button>
        )}
      </div>
    </section>
  );
}

interface PickCardProps {
  item: MenuItem;
  vendor: Vendor;
  rank?: string;
  soldOut: boolean;
  section: string;
  tone: ReturnType<typeof tonesFor>[number];
}

export function PickCard({ item, vendor, rank, soldOut, section, tone }: PickCardProps) {
  const qty = useCart((s) => s.items[item.id]?.qty ?? 0);
  const add = useCart((s) => s.add);
  const decrement = useCart((s) => s.decrement);
  const paused = !vendor.acceptingOrders;
  const addOne = (e: React.MouseEvent<HTMLButtonElement>) => {
    const first = Object.keys(useCart.getState().items).length === 0;
    add(item, vendor.id);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), '#FF6B1A', first);
  };
  return (
    <li className={cx('flex flex-col overflow-hidden rounded-[20px] border border-line bg-surface', soldOut && 'opacity-60')}>
      <button type="button" onClick={() => openDish({ item, vendorId: vendor.id, section, tone, blocked: paused || soldOut })} aria-label={`${item.name}, ${formatPaise(item.pricePaise)}. Open for details`} className="relative block h-[124px] w-full bg-surface-2 text-left">
        <DishPhoto url={item.imageUrl} tone={tone} className="h-full w-full" />
        {rank && <span className="absolute left-2 top-2 flex h-6 items-center rounded-lg bg-[rgb(var(--plum))] px-2 text-[11px] font-extrabold text-[#FFD9B8]">{rank}</span>}
        <span className="absolute right-2 top-2 flex h-[22px] items-center gap-1 rounded-[7px] bg-white/90 px-[7px] text-[11px] font-bold text-ink">
          <span className={cx('h-[7px] w-[7px] rounded-full', item.veg ? 'bg-veg' : 'bg-nonveg')} aria-hidden />
          {item.prepMin ? `${item.prepMin} min` : item.veg ? 'Veg' : 'Non-veg'}
        </span>
      </button>
      <div className="flex flex-1 flex-col px-2.5 pb-3 pt-2.5">
        <h3 className="mt-0.5 line-clamp-2 min-h-[35px] text-sm font-bold leading-[1.25] text-ink">{item.name}</h3>
        {item.desc && <p className="mt-0.5 line-clamp-1 text-xs text-ink-3">{item.desc}</p>}
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="font-display text-lg font-extrabold tabular-nums text-ink">{formatPaise(item.pricePaise)}</span>
          {soldOut ? (
            <span className="text-xs font-bold text-ink-3">Sold out</span>
          ) : qty > 0 ? (
            <div className="flex h-11 items-center rounded-xl bg-[rgb(var(--rust))] font-extrabold text-white">
              <button type="button" onClick={() => decrement(item.id)} aria-label={`One less ${item.name}`} className="pressable h-11 w-[34px] text-xl">
                −
              </button>
              <span className="min-w-4 text-center tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button type="button" onClick={addOne} aria-label={`One more ${item.name}`} className="pressable h-11 w-[34px] text-xl">
                +
              </button>
            </div>
          ) : (
            <button type="button" disabled={paused} onClick={addOne} aria-label={`Add ${item.name}`} className="pressable h-11 rounded-xl border-[1.5px] border-[#C2410C] bg-accent-tint px-4 text-sm font-extrabold text-accent-ink disabled:opacity-50">
              ADD
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** The orange strip of the cheapest dishes. */
function Budget({ cats, tones, vendorId }: { cats: MenuCategory[]; tones: Map<string, Tone>; vendorId: string }) {
  const go = useNav((s) => s.go);
  const cheap = cats
    .flatMap((c) => c.items.map((item) => ({ item, tone: tones.get(c.id)! })))
    .filter((r, i, all) => r.item.pricePaise <= 5000 && all.findIndex((x) => x.item.id === r.item.id) === i)
    .sort((a, b) => a.item.pricePaise - b.item.pricePaise)
    .slice(0, 4);
  if (cheap.length < 2) return null;
  return (
    <section className="mx-4 mt-[26px] rounded-3xl bg-accent p-4" aria-labelledby="home-budget">
      <div className="flex items-baseline justify-between">
        <h2 id="home-budget" className="font-display text-[22px] font-extrabold text-ink">
          Snack break under ₹50
        </h2>
        <button type="button" onClick={() => go({ name: 'shop', vendorId, underPaise: 5000 })} className="flex items-center gap-1 text-[13px] font-extrabold text-ink">
          See all <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.6} />
        </button>
      </div>
      <ul className="mt-3 flex gap-2">
        {cheap.map(({ item, tone }) => (
          <li key={item.id} className="min-w-0 flex-1 rounded-2xl bg-bg p-1.5 text-center">
            <DishPhoto url={item.imageUrl} tone={tone} className="h-16 w-full rounded-xl" />
            <p className="mt-1 line-clamp-2 text-xs font-bold leading-tight text-ink">{item.name}</p>
            <p className="text-xs font-semibold tabular-nums text-ink-2">{formatPaise(item.pricePaise)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The shop owner's "Today's special": one dish at the top, with their note, while it is live. */
function SpecialCard({ vendor, menu, soldOut, tones }: { vendor: Vendor; menu: { categories: MenuCategory[] } | undefined; soldOut: Record<string, boolean>; tones: Map<string, Tone> }) {
  const qty = useCart((s) => (vendor.special ? (s.items[vendor.special.itemId]?.qty ?? 0) : 0));
  const add = useCart((s) => s.add);
  const special = vendor.special;
  if (!special || !isSpecialLive(special) || !menu) return null;
  const cat = menu.categories.find((c) => c.items.some((i) => i.id === special.itemId));
  const item = cat?.items.find((i) => i.id === special.itemId);
  if (!cat || !item) return null;
  const tone = tones.get(cat.id);
  const out = Boolean(soldOut[item.id]);
  const paused = !vendor.acceptingOrders;
  const addOne = (e: React.MouseEvent<HTMLButtonElement>) => {
    const first = Object.keys(useCart.getState().items).length === 0;
    add(item, vendor.id);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), '#FF6B1A', first);
  };
  return (
    <section aria-label="Today's special" className="mx-4 mt-5 overflow-hidden rounded-3xl bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]">
      <button type="button" onClick={() => tone && openDish({ item, vendorId: vendor.id, section: cleanLabel(cat.name), tone, blocked: paused || out })} aria-label={`${item.name}. Open for details`} className="block h-[170px] w-full bg-white/10 text-left">
        {item.imageUrl && <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
      </button>
      <div className="p-4">
        <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#FFB27A]">Today's special · {vendor.name}</p>
        <h2 className="mt-1 font-display text-[24px] font-extrabold leading-tight">{item.name}</h2>
        {special.note && <p className="mt-1 text-[14px] opacity-85">{special.note}</p>}
        <div className="mt-3 flex items-center justify-between">
          <b className="font-display text-[22px] tabular-nums">{formatPaise(item.pricePaise)}</b>
          {out ? (
            <span className="rounded-[12px] bg-white/10 px-4 py-2.5 text-[13px] font-bold">Sold out today</span>
          ) : (
            <button type="button" disabled={paused} onClick={addOne} aria-label={`Add ${item.name}`} className="pressable h-11 rounded-[12px] bg-accent px-6 text-[15px] font-extrabold text-ink disabled:opacity-50">
              {qty > 0 ? `ADD · ${qty} in cart` : 'ADD'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
