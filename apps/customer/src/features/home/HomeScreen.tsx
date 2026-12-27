import { useMemo, useState } from 'react';
import { ArrowRight, Search, UserRound } from 'lucide-react';
import { MEAL_KEYS, MEAL_LABELS, formatPaise, isSpecialLive, thumbUrlOf, type MealKey, type MenuItem, type Order } from '@foodcourt/shared';
import { useAuth } from '../../lib/authStore';
import { bestDishes, takeTurns, useCourt, type CourtSection, type CourtShop } from '../../lib/court';
import { cleanLabel, cx } from '../../lib/format';
import { LANGS, count, t, useLang } from '../../lib/i18n';
import { dayWord, shopLine } from '../../lib/shop';
import { jsonEqual, useLocal } from '../../lib/store';
import { useVeg } from '../../lib/veg';
import { Avatar } from '../account/Avatar';
import { useProfile } from '../auth/profileStore';
import { AddControl } from '../menu/AddControl';
import { CourtShops } from '../menu/CourtShops';
import { openDish } from '../menu/dishStore';
import { shelvesForTab, type TabKey } from '../menu/meals';
import { PickCard } from '../menu/PickCard';
import type { Tone } from '../menu/tones';
import { VegSwitch } from '../menu/VegSwitch';
import { useNav } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';
import { LANDING_URL } from '../session/site';
import { LegalLinks } from '../ui/LegalLinks';
import { useUi } from '../ui/uiStore';
import { DishPhoto } from './DishPhoto';

/** Which meal the court is serving now (India time): the tab that opens first, tagged NOW. */
function mealNow(date = new Date()): MealKey {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(date)) % 24;
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 19 ? 'snacks' : 'dinner';
}

/** A line like "Idli & Breakfast, Dosa & Rice" from the sections a meal shows. */
const heroTitle = (cats: CourtSection[]): string => {
  const names = [...new Set(cats.map((c) => cleanLabel(c.name)))].slice(0, 3);
  if (names.length === 0) return t('Fresh from the kitchen');
  if (names.length === 1) return names[0]!;
  // "Rice & Biryani, Roti & Poori": names that already hold an "&" are only comma-joined.
  return names.some((n) => n.includes('&')) ? names.slice(0, 2).join(', ') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
};

const UNDER = 5000;
const TILE_COLOURS = ['--tile-1', '--tile-2', '--tile-3', '--tile-4', '--tile-5', '--tile-6'] as const;
const photoOf = (items: MenuItem[], skip = 0): string | undefined => items.filter((i) => i.imageUrl).at(skip)?.imageUrl;

export function HomeScreen() {
  const vegOnly = useVeg((s) => s.on);
  const court = useCourt(vegOnly);
  const go = useNav((s) => s.go);
  const now = useMemo(() => mealNow(), []);
  const [tab, setTab] = useState<TabKey>(now);
  const maintenance = useLocal((s) => s.config.flags.maintenance);

  // Food that can be ordered now comes first; with every shop shut, the whole court still shows what it cooks.
  const open = court.filter((s) => s.state === 'open');
  const serving = open.length > 0 ? open : court;
  const shelves = useMemo(() => takeTurns(serving.map((s) => shelvesForTab(s.sections, tab))), [court, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const picks = useMemo(() => takeTurns(serving.map((s) => bestDishes(s, shelvesForTab(s.sections, tab)))).slice(0, 8), [court, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const manyShops = court.length > 1;
  const specials = court.filter((s) => s.state === 'open' && s.vendor.special && isSpecialLive(s.vendor.special)).slice(0, 3);
  const sections = useMemo(() => court.flatMap((s) => s.sections), [court]);
  const underFifty = () => (manyShops ? openSearch('under ₹50') : go({ name: 'shop', vendorId: court[0]?.vendor.id, underPaise: UNDER }));

  return (
    <div className="mx-auto max-w-md pb-48 md:max-w-6xl">
      <TopBar />
      <button
        type="button"
        onClick={() => openSearch()}
        className="pressable mx-4 mb-3 mt-1 flex min-h-[52px] w-[calc(100%-2rem)] items-center gap-2.5 rounded-2xl border-[1.5px] border-ink bg-surface px-4 py-2 text-left shadow-[0_3px_0_rgb(var(--ink))] lg:hidden"
      >
        <Search className="h-5 w-5 shrink-0 text-ink" strokeWidth={2.4} aria-hidden />
        <span className="text-[0.9375rem] text-ink-2">{t('Search a dish: dosa, tea, biriyani')}</span>
      </button>

      {maintenance && (
        <p role="status" className="mx-4 mb-3 rounded-[16px] bg-danger-tint px-4 py-3 text-[0.9062rem] leading-snug text-ink ring-1 ring-inset ring-danger/20">
          <b>{t('Ordering is paused for now.')}</b> {t('You can keep browsing. Your cart is saved.')}
        </p>
      )}

      <Hero court={court} open={open} meal={tab} cats={shelves} bubbles={picks.slice(0, 2).map((p) => ({ url: p.item.imageUrl, tone: p.section.tone }))} />

      {specials.map((s) => (
        <SpecialCard key={s.vendor.id} shop={s} />
      ))}

      <MealTabs now={now} value={tab} onChange={setTab} />
      <OrderAgain />

      {picks.length > 0 && (
        <section className="mt-[22px] px-4" aria-labelledby="home-picks">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="home-picks" className="font-display text-[1.375rem] font-extrabold leading-tight text-ink">
                {tab === 'favourites' ? t('Favourites') : t(MEAL_LABELS[tab])}
              </h2>
              <p className="mt-0.5 text-[0.875rem] text-ink-3">{tab === 'favourites' ? t('Picked by the shops') : t('Most ordered first')}</p>
            </div>
            <VegSwitch />
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {picks.map(({ item, section }) => (
              <PickCard key={item.id} item={item} vendor={section.vendor} soldOut={false} section={cleanLabel(section.name)} tone={section.tone} showShop={manyShops} />
            ))}
          </ul>
        </section>
      )}
      {picks.length === 0 && court.length > 0 && (
        <div className="mt-[22px] flex flex-wrap items-center justify-between gap-3 px-4">
          <p className="text-[0.9375rem] text-ink-2">{vegOnly ? t('No veg dishes here right now.') : t('Nothing is listed for this meal yet.')}</p>
          <VegSwitch />
        </div>
      )}

      <Craving sections={sections} manyShops={manyShops} onUnder={underFifty} />

      <CourtShops vendors={court.map((s) => s.vendor)} onPick={(id) => go({ name: 'shop', vendorId: id })} />

      <Budget shops={serving} onAll={underFifty} manyShops={manyShops} />

      <LegalLinks className="mt-10 px-4" />
    </div>
  );
}

function TopBar() {
  const user = useAuth((s) => s.user);
  const profile = useProfile((s) => s.profile);
  const show = useUi((s) => s.show);
  const showHub = useUi((s) => s.showHub);
  const showLogin = useUi((s) => s.showLogin);
  const lang = useLang((s) => s.lang);
  const member = Boolean(user?.member);
  const name = (member ? profile?.name || user?.name : null) ?? t('Guest');
  const unread = useLocal((s) => Object.values(s.inbox).filter((m) => m.uid === user?.uid && !m.readAt).length);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3.5 lg:hidden">
      <a href={LANDING_URL} aria-label={t('About Qrave')} className="flex min-h-11 shrink-0 items-center">
        <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="block h-[26px] w-auto select-none" draggable={false} />
      </a>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => show('look')} aria-label={t('Language and text size')} className="pressable flex h-11 items-center gap-1 rounded-full border border-line-strong bg-surface px-3 text-[0.875rem] font-bold text-ink">
          {LANGS.map((l) => (
            <span key={l.key} lang={l.key} className={l.key === lang ? 'text-ink underline decoration-2 underline-offset-4' : 'text-ink-3'}>
              {l.short}
            </span>
          ))}
        </button>
        {!member && (
          <button type="button" onClick={() => showLogin()} className="pressable min-h-11 whitespace-nowrap rounded-full bg-[rgb(var(--plum))] px-4 text-[0.875rem] font-bold text-[#FFD9B8]">
            {t('Sign in')}
          </button>
        )}
        <button type="button" onClick={() => showHub()} aria-label={unread > 0 ? `${t('Your account')}, ${count(unread, 'new message', 'new messages')}` : t('Your account')} className="pressable relative">
          {member ? (
            <Avatar name={name} photoURL={user?.photoURL} size={44} />
          ) : (
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[rgb(var(--plum))] text-[#FFD9B8]">
              <UserRound className="h-5 w-5" strokeWidth={2} aria-hidden />
            </span>
          )}
          {unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-accent ring-2 ring-bg" aria-hidden />}
        </button>
      </div>
    </div>
  );
}

interface HeroProps {
  court: CourtShop[];
  open: CourtShop[];
  meal: TabKey;
  cats: CourtSection[];
  bubbles: Array<{ url?: string; tone: Tone }>;
}

function Hero({ court, open, meal, cats, bubbles }: HeroProps) {
  const [a, b] = bubbles;
  const title = heroTitle(cats);
  const only = court.length === 1 ? court[0] : undefined;
  const waits = open.map((s) => s.vendor.defaultPrepMin).filter((n) => n > 0);
  const [low, high] = [Math.min(...waits), Math.max(...waits)];
  const chip = 'flex min-h-[30px] items-center rounded-full bg-white/10 px-3 py-1 text-[0.8125rem] font-semibold';
  return (
    <section aria-label={t('Now serving')} className="relative mx-4 overflow-hidden rounded-3xl bg-[rgb(var(--plum))] px-[18px] pb-4 pt-[18px] text-[rgb(var(--plum-ink))]">
      <div className="absolute -right-[26px] top-[22px] h-[170px] w-[170px] big:hidden" aria-hidden>
        {a && <DishPhoto url={a.url} tone={a.tone} className="absolute right-[30px] top-0 h-[118px] w-[118px] -rotate-6 rounded-full border-4 border-[rgb(var(--plum))]" />}
        {b && <DishPhoto url={b.url} tone={b.tone} className="absolute right-0 top-[86px] h-[92px] w-[92px] rounded-full border-4 border-[rgb(var(--plum))]" />}
      </div>
      <div className="relative">
        <p className="flex items-center gap-2 text-[0.8125rem] font-bold text-[#FFB27A]">
          <span className={cx('h-2 w-2 rounded-full', open.length ? 'bg-[#3DDC84] shadow-[0_0_0_4px_rgba(61,220,132,0.2)]' : 'bg-[#FFB27A]')} aria-hidden />
          {open.length ? t('Now serving') : t('Menu')} · {meal === 'favourites' ? t('Favourites') : t(MEAL_LABELS[meal])}
        </p>
        <h1 className={cx('mt-2.5 max-w-[14rem] big:max-w-none font-display font-extrabold leading-[1] tracking-[-0.02em] [overflow-wrap:anywhere]', title.length > 24 ? 'text-[1.875rem]' : 'text-[2.375rem]')}>{title}</h1>
        {court.length > 0 && (
          <p className="mt-2.5 max-w-[13rem] text-[0.875rem] leading-[1.4] text-[#E9D6CC]">
            {only ? `${only.vendor.name}. ${shopLine(only.vendor, only.state === 'paused' && only.vendor.acceptingOrders)}.` : open.length ? t('{n} of {total} shops open now.', { n: open.length, total: court.length }) : t('No shop is open right now. You can still look around.')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {waits.length > 0 && <span className={chip}>{low === high ? t('Ready in about {n} min', { n: low }) : t('Ready in about {a} to {b} min', { a: low, b: high })}</span>}
          <span className={chip}>{t('Pickup at the counter')}</span>
        </div>
      </div>
    </section>
  );
}

function MealTabs({ now, value, onChange }: { now: MealKey; value: TabKey; onChange: (key: TabKey) => void }) {
  const pill = (on: boolean) => cx('pressable flex h-11 shrink-0 items-center rounded-full border-[1.5px] px-4 text-sm font-bold', on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink');
  return (
    <div role="group" aria-label={t('Meal')} className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {MEAL_KEYS.map((k) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={pill(value === k)}>
          {t(MEAL_LABELS[k])}
          {k === now && <span className="ml-1.5 rounded-full bg-[#3DDC84] px-1.5 py-0.5 text-[0.75rem] font-extrabold text-[#0B3D1F]">{t('Now')}</span>}
        </button>
      ))}
      <button type="button" aria-pressed={value === 'favourites'} onClick={() => onChange('favourites')} className={pill(value === 'favourites')}>
        {t('Favourites')}
      </button>
    </div>
  );
}

/** A signed-in diner's last orders, and one tap to put the latest back in the cart. */
function OrderAgain() {
  const user = useAuth((s) => s.user);
  const showHub = useUi((s) => s.showHub);
  const orders = useLocal((s) => s.orders, jsonEqual);
  const menus = useLocal((s) => s.menus);
  const mine = useMemo(
    () =>
      Object.values(orders)
        .filter((o: Order) => o.uid === user?.uid && o.items.length > 0 && (o.status === 'COMPLETED' || o.status === 'PAID' || o.status === 'PARTIALLY_REFUNDED'))
        .sort((x, y) => y.createdAt - x.createdAt)
        .slice(0, 2),
    [orders, user?.uid]
  );
  if (!user?.member || mine.length === 0) return null;
  const imageOf = (o: Order) => {
    const first = o.items[0]!;
    const url = menus[first.vendorId]?.categories.flatMap((c) => c.items).find((i) => i.id === first.itemId)?.imageUrl;
    return url ? (thumbUrlOf(url) ?? url) : undefined;
  };
  // The account code says which dishes are gone today; it loads only when somebody reorders.
  const again = (o: Order) => void import('../account/data').then((m) => m.reorder(o));
  return (
    <section className="px-4 pt-[18px]" aria-labelledby="home-again">
      <div className="flex items-center justify-between">
        <h2 id="home-again" className="font-display text-[1.375rem] font-extrabold text-ink">
          {t('Order again')}
        </h2>
        <button type="button" onClick={() => showHub()} className="min-h-11 px-1 text-[0.875rem] font-bold text-[#A8370A]">
          {t('All my orders')}
        </button>
      </div>
      <ul className="mt-1.5 grid gap-2.5 md:grid-cols-2">
        {mine.map((o) => {
          const img = imageOf(o);
          return (
            <li key={o.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-2.5">
              {img ? <img src={img} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-xl bg-surface-2" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[0.9062rem] font-bold leading-tight text-ink">{o.items.map((i) => i.name).join(', ')}</p>
                <p className="mt-0.5 text-[0.8125rem] text-ink-3">
                  {dayWord(o.createdAt)} · {formatPaise(o.totals.totalPaise)}
                </p>
              </div>
              <button type="button" onClick={() => again(o)} aria-label={`${t('Order again')}: ${o.items.map((i) => i.name).join(', ')}`} className="pressable min-h-11 shrink-0 rounded-[12px] border-[1.5px] border-[#C2410C] bg-accent-tint px-3 text-[0.875rem] font-bold text-accent-ink">
                {t('Again')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "What are you craving?": the sections of every shop as a coloured grid, open shops first, biggest first. */
function Craving({ sections, manyShops, onUnder }: { sections: CourtSection[]; manyShops: boolean; onUnder: () => void }) {
  const go = useNav((s) => s.go);
  const byShop = new Map<string, CourtSection[]>();
  for (const c of sections) byShop.set(c.vendor.id, [...(byShop.get(c.vendor.id) ?? []), c]);
  const ranked = takeTurns([...byShop.values()].map((list) => [...list].sort((a, b) => b.items.length - a.items.length)));
  const [big, ...rest] = ranked;
  if (!big) return null;
  const small = rest.slice(0, 5);
  const wide = rest[5];
  const under = sections.some((c) => c.items.some((i) => i.pricePaise <= UNDER));
  const open = (c: CourtSection) => go({ name: 'category', vendorId: c.vendor.id, section: c.id });
  const about = (c: CourtSection) => `${manyShops ? `${c.vendor.name} · ` : ''}${count(c.items.length, 'dish', 'dishes')} · ${t('from {price}', { price: formatPaise(Math.min(...c.items.map((i) => i.pricePaise))) })}`;
  return (
    <section className="px-4 pt-[26px]" aria-labelledby="home-craving">
      <h2 id="home-craving" className="font-display text-[1.375rem] font-extrabold text-ink">
        {t('What are you craving?')}
      </h2>
      <div className="mt-3 grid auto-rows-[minmax(6.5rem,auto)] grid-cols-3 gap-2">
        <button type="button" onClick={() => open(big)} className="pressable relative col-span-2 row-span-2 flex flex-col items-start justify-start overflow-hidden rounded-[20px] p-3.5 text-left" style={{ background: 'rgb(var(--tile-1))' }}>
          <DishPhoto url={photoOf(big.items)} tone={big.tone} className="absolute -bottom-3.5 -right-[18px] h-[140px] w-[160px] rounded-full border-[5px] border-bg" />
          <span className="relative block font-display text-2xl font-extrabold leading-none text-[#3B1A06]">{cleanLabel(big.name)}</span>
          <span className="relative mt-1.5 block text-[0.8125rem] font-semibold text-[#6B3110]">{about(big)}</span>
        </button>
        {small.map((c, i) => (
          <button key={`${c.vendor.id}-${c.id}`} type="button" onClick={() => open(c)} className="pressable relative flex flex-col items-start justify-start overflow-hidden rounded-[20px] p-2.5 text-left" style={{ background: `rgb(var(${TILE_COLOURS[(i + 1) % TILE_COLOURS.length]}))` }}>
            <DishPhoto url={photoOf(c.items)} tone={c.tone} className="absolute -bottom-3 -right-2.5 h-[62px] w-[62px] rounded-full" />
            <span className="relative block text-[0.875rem] font-extrabold leading-[1.15] text-ink">{cleanLabel(c.name)}</span>
            {manyShops && <span className="relative mt-0.5 block text-[0.75rem] font-semibold leading-tight text-ink-2">{c.vendor.name}</span>}
          </button>
        ))}
        {wide && (
          <button type="button" onClick={() => open(wide)} className="pressable relative col-span-2 flex flex-col items-start justify-start overflow-hidden rounded-[20px] bg-[rgb(var(--plum))] px-3.5 py-3 text-left text-[rgb(var(--plum-ink))]">
            <DishPhoto url={photoOf(wide.items)} tone={wide.tone} className="absolute -right-2 top-4 h-[76px] w-[76px] rounded-full border-[3px] border-[rgb(var(--plum))]" />
            <span className="relative block max-w-[70%] text-[0.9375rem] font-extrabold">{cleanLabel(wide.name)}</span>
            <span className="relative mt-[3px] block max-w-[70%] text-[0.8125rem] text-[#E9D6CC]">{about(wide)}</span>
          </button>
        )}
        {under && (
          <button type="button" onClick={onUnder} className="pressable flex flex-col justify-between rounded-[20px] bg-accent p-2.5 text-left text-ink">
            <span className="text-[0.8125rem] font-bold">{t('Budget')}</span>
            <span className="font-display text-[1.375rem] font-extrabold leading-[0.95]">{t('Under ₹50')}</span>
          </button>
        )}
      </div>
    </section>
  );
}

/** The orange strip of the cheapest dishes, one shop after another. */
function Budget({ shops, onAll, manyShops }: { shops: CourtShop[]; onAll: () => void; manyShops: boolean }) {
  const cheap = takeTurns(
    shops.map((s) =>
      bestDishes(s, s.sections)
        .filter((d) => d.item.pricePaise <= UNDER)
        .sort((a, b) => a.item.pricePaise - b.item.pricePaise)
    )
  ).slice(0, 4);
  if (cheap.length < 2) return null;
  return (
    <section className="mx-4 mt-[26px] rounded-3xl bg-accent p-4" aria-labelledby="home-budget">
      <div className="flex items-center justify-between gap-2">
        <h2 id="home-budget" className="font-display text-[1.375rem] font-extrabold leading-tight text-ink">
          {t('Snack break under ₹50')}
        </h2>
        <button type="button" onClick={onAll} aria-label={t('See every dish under ₹50')} className="flex min-h-11 shrink-0 items-center gap-1 text-[0.875rem] font-extrabold text-ink">
          {t('See all')} <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden />
        </button>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        {cheap.map(({ item, section }) => (
          <li key={item.id}>
            <button type="button" onClick={() => openDish({ item, vendorId: section.vendor.id, section: cleanLabel(section.name), tone: section.tone })} className="pressable flex h-full w-full items-center gap-2.5 rounded-2xl bg-bg p-1.5 text-left">
              <DishPhoto url={item.imageUrl} tone={section.tone} className="h-14 w-14 shrink-0 rounded-xl" />
              <span className="min-w-0">
                <span className="line-clamp-2 text-[0.8438rem] font-bold leading-tight text-ink">{item.name}</span>
                <span className="block text-[0.8125rem] font-semibold tabular-nums text-ink-2">
                  {formatPaise(item.pricePaise)}
                  {manyShops ? ` · ${section.vendor.name}` : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A shop owner's "Today's special": one dish at the top, with their note, while it is live and the shop is open. */
function SpecialCard({ shop }: { shop: CourtShop }) {
  const special = shop.vendor.special!;
  const section = shop.sections.find((c) => c.items.some((i) => i.id === special.itemId));
  const item = section?.items.find((i) => i.id === special.itemId);
  if (!section || !item) return null;
  return (
    <section aria-label={`${t("Today's special")}: ${item.name}`} className="relative mx-4 mt-5 overflow-hidden rounded-3xl bg-[rgb(var(--plum))] text-[rgb(var(--plum-ink))]">
      {item.imageUrl && <img src={item.imageUrl} alt="" className="block h-[170px] w-full object-cover" loading="lazy" />}
      <div className="p-4">
        <p className="text-[0.8125rem] font-extrabold text-[#FFB27A]">
          {t("Today's special")} · {shop.vendor.name}
        </p>
        <h2 className="mt-1 font-display text-[1.5rem] font-extrabold leading-tight">
          <button type="button" onClick={() => openDish({ item, vendorId: shop.vendor.id, section: cleanLabel(section.name), tone: section.tone })} className="text-left after:absolute after:inset-0">
            {item.name}
          </button>
        </h2>
        {special.note && <p className="mt-1 text-[0.9062rem] opacity-90">{special.note}</p>}
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="flex items-baseline gap-2">
            <b className="font-display text-[1.375rem] tabular-nums">{formatPaise(item.pricePaise)}</b>
            <span className="text-[0.875rem]">{item.veg ? t('Veg') : t('Non-veg')}</span>
          </p>
          <AddControl item={item} vendorId={shop.vendor.id} state={shop.state} soldOut={Boolean(shop.soldOut[item.id])} className="z-[1] w-[132px]" />
        </div>
      </div>
    </section>
  );
}
