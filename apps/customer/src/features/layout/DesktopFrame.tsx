import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import { computeOrderTotals, formatPaise, isOpenAt, thumbUrlOf } from '@foodcourt/shared';
import { useAuth } from '../../lib/authStore';
import { cleanLabel, cx } from '../../lib/format';
import { jsonEqual, useLocal } from '../../lib/store';
import { useProfile } from '../auth/profileStore';
import { useCart } from '../cart/cartStore';
import { useNav } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';
import { LANDING_URL } from '../session/orderMode';
import { useUi } from '../ui/uiStore';

/**
 * The desktop layout (1024 px and up), like the canvas: a top bar with search, a menu list on the left, the page
 * in the middle and "Your order" on the right. Below that width the page is shown alone, as on a phone.
 */
export function DesktopFrame({ children }: { children: ReactNode }) {
  const wide = useWide();
  // One copy of the page is rendered, wrapped or not, so nothing mounts twice.
  if (!wide) return <>{children}</>;
  return (
    <>
      <Top />
      <div className="mx-auto grid max-w-[1400px] grid-cols-[200px_minmax(0,1fr)_340px] gap-7 px-10 pt-6">
        <Menu />
        <div className="min-w-0 [&>*]:!max-w-none">{children}</div>
        <Order />
      </div>
    </>
  );
}

function useWide(): boolean {
  const query = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

function Top() {
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const vendor = vendors[0];
  const user = useAuth((s) => s.user);
  const profile = useProfile((s) => s.profile);
  const showHub = useUi((s) => s.showHub);
  const showLogin = useUi((s) => s.showLogin);
  const member = Boolean(user?.member);
  const name = (member ? profile?.name || user?.name : null) ?? 'Guest';
  const open = vendor ? vendor.acceptingOrders && isOpenAt(vendor.hours) : false;
  return (
    <header className="sticky top-0 z-header flex items-center gap-5 border-b border-line/70 bg-bg/90 px-10 py-3.5 backdrop-blur-xl">
      <a href={LANDING_URL} aria-label="Qrave, home" className="shrink-0">
        <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="block h-9 w-auto select-none" draggable={false} />
      </a>
      <button type="button" onClick={openSearch} className="pressable flex h-[54px] min-w-0 flex-1 items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-surface px-5 text-left shadow-[0_3px_0_rgb(var(--ink))]">
        <Search className="h-5 w-5 shrink-0 text-ink" strokeWidth={2.4} />
        <span className="flex-1 truncate text-[16px] text-ink-3">Search “masala dosa”, “boba”, “waffle”</span>
        <kbd className="rounded-md bg-surface-2 px-2 py-0.5 text-[13px] font-bold text-ink-2">/</kbd>
      </button>
      {vendor && (
        <span className={cx('flex shrink-0 items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4', open ? 'bg-ready-tint' : 'bg-prep-tint')}>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-surface text-[13px] font-extrabold text-ink-2">{vendor.code}</span>
          <span className="leading-tight">
            <span className={cx('block text-[14px] font-extrabold', open ? 'text-ready' : 'text-prep')}>{vendor.name}</span>
            <span className="block text-[12.5px] text-ink-2">{open ? `Open till ${vendor.hours.close}` : vendor.acceptingOrders ? `Opens ${vendor.hours.open}` : 'Not taking orders'}</span>
          </span>
        </span>
      )}
      {member ? (
        <button type="button" onClick={() => showHub()} aria-label="Your account" className="pressable flex h-12 shrink-0 items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[rgb(var(--plum))] text-[14px] font-extrabold text-[#FFD9B8]">{name.slice(0, 1).toUpperCase()}</span>
          <span className="text-[14.5px] font-extrabold text-ink">{name.split(' ')[0]}</span>
        </button>
      ) : (
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => showHub()} aria-label="Your account" className="pressable h-12 rounded-full border border-line bg-surface px-5 text-[14.5px] font-extrabold text-ink">
            Your orders
          </button>
          <button type="button" onClick={() => showLogin()} className="pressable h-12 rounded-full bg-[rgb(var(--plum))] px-5 text-[14.5px] font-extrabold text-[#FFD9B8]">
            Sign in
          </button>
        </div>
      )}
    </header>
  );
}

function Menu() {
  const go = useNav((s) => s.go);
  const page = useNav((s) => s.page);
  const vendor = useLocal((s) => s.vendors[0]);
  const menu = useLocal((s) => (s.vendors[0] ? s.menus[s.vendors[0].id] : undefined));
  if (!vendor || !menu) return <nav aria-label="Menu" />;
  const total = menu.categories.reduce((n, c) => n + c.items.length, 0);
  const row = (active: boolean) => cx('pressable flex h-[46px] w-full items-center justify-between rounded-[14px] px-4 text-left text-[15px] font-bold', active ? 'bg-ink text-white' : 'text-ink hover:bg-surface-2');
  return (
    <nav aria-label="Menu" className="sticky top-[96px] self-start pb-8">
      <p className="mb-2 px-1 text-[12px] font-extrabold uppercase tracking-[0.14em] text-accent-ink">Menu</p>
      <button type="button" onClick={() => go({ name: 'home' })} aria-current={page.name === 'home' ? 'page' : undefined} className={row(page.name === 'home')}>
        Most ordered <span className={page.name === 'home' ? 'text-white/70' : 'text-ink-3'}>{Math.min(12, total)}</span>
      </button>
      {menu.categories.map((c) => {
        const active = page.name === 'category' && page.section === c.id;
        return (
          <button key={c.id} type="button" onClick={() => go({ name: 'category', vendorId: vendor.id, section: c.id })} aria-current={active ? 'page' : undefined} className={row(active)}>
            <span className="truncate">{cleanLabel(c.name)}</span> <span className={active ? 'text-white/70' : 'text-ink-3'}>{c.items.length}</span>
          </button>
        );
      })}
    </nav>
  );
}

function Order() {
  const items = useCart((s) => s.items);
  const add = useCart((s) => s.add);
  const decrement = useCart((s) => s.decrement);
  const config = useLocal((s) => s.config, jsonEqual);
  const menus = useLocal((s) => s.menus);
  const show = useUi((s) => s.show);
  const list = useMemo(() => Object.values(items), [items]);
  const totals = useMemo(() => computeOrderTotals({ items: list, config }), [list, config]);
  const dishes = list.reduce((n, i) => n + i.qty, 0);
  const photo = (vendorId: string, itemId: string) => {
    const url = menus[vendorId]?.categories.flatMap((c) => c.items).find((i) => i.id === itemId)?.imageUrl;
    return url ? (thumbUrlOf(url) ?? url) : null;
  };
  return (
    <aside aria-label="Your order" className="sticky top-[96px] self-start">
      <section className="rounded-[22px] border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[22px] font-extrabold text-ink">Your order</h2>
          <span className="text-[13px] text-ink-3">Pickup</span>
        </div>
        {list.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-ink-3">Add a dish and it shows up here.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-3">
              {list.map((i) => (
                <li key={i.id} className="flex items-center gap-3">
                  {photo(i.vendorId, i.itemId) ? <img src={photo(i.vendorId, i.itemId)!} alt="" className="h-12 w-12 shrink-0 rounded-[10px] object-cover" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-[10px] bg-surface-2" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-extrabold text-ink">{i.name}</p>
                    <p className="truncate text-[12px] text-ink-3">{i.note ?? formatPaise(i.pricePaise + (config.platformFeePaise || 0))}</p>
                  </div>
                  <div className="flex h-10 items-center rounded-[10px] border-[1.5px] border-ink">
                    <button type="button" aria-label={`One less ${i.name}`} onClick={() => decrement(i.itemId)} className="pressable grid h-10 w-8 place-items-center">
                      <Minus className="h-3.5 w-3.5" strokeWidth={3} />
                    </button>
                    <span className="w-5 text-center text-[14px] font-extrabold tabular-nums">{i.qty}</span>
                    <button type="button" aria-label={`One more ${i.name}`} onClick={() => add({ id: i.itemId, name: i.name, pricePaise: i.pricePaise, veg: i.veg }, i.vendorId)} className="pressable grid h-10 w-8 place-items-center">
                      <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-[13.5px] text-ink-2">
              <div className="flex justify-between"><dt>Dish prices ({dishes}), GST included</dt><dd className="tabular-nums">{formatPaise(totals.subtotalPaise)}</dd></div>
              {totals.platformFeePaise > 0 && <div className="flex justify-between"><dt>Qrave fee · {formatPaise(config.platformFeePaise)} × {dishes} {dishes === 1 ? 'dish' : 'dishes'}</dt><dd className="tabular-nums">{formatPaise(totals.platformFeePaise)}</dd></div>}
              <div className="flex items-baseline justify-between pt-2 text-ink"><dt className="text-[16px] font-extrabold">To pay</dt><dd className="font-display text-[26px] font-extrabold tabular-nums">{formatPaise(totals.totalPaise)}</dd></div>
            </dl>
            <button type="button" onClick={() => show('cart')} aria-label={`View cart, Pay ${formatPaise(totals.totalPaise)}`} className="pressable mt-4 h-[56px] w-full rounded-[16px] bg-accent text-[17px] font-extrabold text-ink shadow-[0_3px_0_rgb(var(--ink))]">
              Pay {formatPaise(totals.totalPaise)}
              <span className="sr-only"> · {dishes} {dishes === 1 ? 'item' : 'items'}</span>
            </button>
          </>
        )}
      </section>
    </aside>
  );
}
