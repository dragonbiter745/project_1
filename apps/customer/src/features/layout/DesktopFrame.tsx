import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import { computeOrderTotals, formatPaise, thumbUrlOf } from '@foodcourt/shared';
import { useAuth } from '../../lib/authStore';
import { useCourt } from '../../lib/court';
import { cleanLabel, cx } from '../../lib/format';
import { LANGS, count, t, useLang } from '../../lib/i18n';
import { shopLine } from '../../lib/shop';
import { useVeg } from '../../lib/veg';
import { jsonEqual, useLocal } from '../../lib/store';
import { useProfile } from '../auth/profileStore';
import { useCart } from '../cart/cartStore';
import { useNav } from '../nav/navStore';
import { openSearch } from '../search/SearchHost';
import { LANDING_URL } from '../session/site';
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
      <div className="mx-auto grid max-w-[1400px] grid-cols-[220px_minmax(0,1fr)_340px] gap-7 px-10 pt-6">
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
  const lang = useLang((s) => s.lang);
  const show = useUi((s) => s.show);
  const user = useAuth((s) => s.user);
  const profile = useProfile((s) => s.profile);
  const showHub = useUi((s) => s.showHub);
  const showLogin = useUi((s) => s.showLogin);
  const member = Boolean(user?.member);
  const name = (member ? profile?.name || user?.name : null) ?? 'Guest';
  // "/" opens search, as the key drawn in the field says, unless something is being typed or a sheet is open.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || el.closest('input,textarea,select,[role=dialog]')) return;
      e.preventDefault();
      openSearch();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  return (
    <header className="sticky top-0 z-header flex items-center gap-5 border-b border-line/70 bg-bg/90 px-10 py-3.5 backdrop-blur-xl">
      <a href={LANDING_URL} aria-label={t('Qrave, home')} className="shrink-0">
        <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="block h-9 w-auto select-none" draggable={false} />
      </a>
      <button type="button" onClick={() => openSearch()} className="pressable flex min-h-[3.375rem] min-w-0 flex-1 items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-surface px-5 text-left shadow-[0_3px_0_rgb(var(--ink))]">
        <Search className="h-5 w-5 shrink-0 text-ink" strokeWidth={2.4} />
        <span className="flex-1 truncate text-[1rem] text-ink-3">{t('Search a dish: dosa, tea, biriyani')}</span>
        <kbd className="rounded-md bg-surface-2 px-2 py-0.5 text-[0.8125rem] font-bold text-ink-2">/</kbd>
      </button>
      <button type="button" onClick={() => show('look')} aria-label={t('Language and text size')} className="pressable flex h-12 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-4 text-[0.9375rem] font-bold text-ink">
        {LANGS.map((l) => (
          <span key={l.key} lang={l.key} className={l.key === lang ? 'text-ink underline decoration-2 underline-offset-4' : 'text-ink-3'}>
            {l.short}
          </span>
        ))}
      </button>
      {member ? (
        <button type="button" onClick={() => showHub()} aria-label={t('Your account')} className="pressable flex h-12 shrink-0 items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[rgb(var(--plum))] text-[0.875rem] font-extrabold text-[#FFD9B8]">{name.slice(0, 1).toUpperCase()}</span>
          <span className="text-[0.9062rem] font-extrabold text-ink">{name.split(' ')[0]}</span>
        </button>
      ) : (
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => showHub()} aria-label={t('Your account')} className="pressable h-12 rounded-full border border-line bg-surface px-5 text-[0.9062rem] font-extrabold text-ink">
            {t('Your orders')}
          </button>
          <button type="button" onClick={() => showLogin()} className="pressable h-12 rounded-full bg-[rgb(var(--plum))] px-5 text-[0.9062rem] font-extrabold text-[#FFD9B8]">
            {t('Sign in')}
          </button>
        </div>
      )}
    </header>
  );
}

function Menu() {
  const go = useNav((s) => s.go);
  const page = useNav((s) => s.page);
  const vegOnly = useVeg((s) => s.on);
  const court = useCourt(vegOnly);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  const row = (active: boolean) => cx('pressable flex min-h-[46px] w-full items-center justify-between gap-2 rounded-[14px] px-4 py-2 text-left text-[0.9375rem] font-bold', active ? 'bg-ink text-white' : 'text-ink hover:bg-surface-2');
  const shopOpen = page.name === 'home' ? null : (page.vendorId ?? court[0]?.vendor.id);
  return (
    <nav aria-label={t('Shops and sections')} className="sticky top-[96px] max-h-[calc(100dvh-110px)] self-start overflow-y-auto pb-8 [scrollbar-width:thin]">
      <button type="button" onClick={() => go({ name: 'home' })} aria-current={page.name === 'home' ? 'page' : undefined} className={row(page.name === 'home')}>
        {t('Home')}
      </button>
      {court.map(({ vendor, sections }) => {
        // One shop: its sections are always listed. Several: only the one being looked at, so the list stays short.
        const showing = court.length === 1 || shopOpen === vendor.id;
        const here = page.name === 'shop' && shopOpen === vendor.id;
        return (
          <div key={vendor.id} className="mt-3">
            <button type="button" onClick={() => go({ name: 'shop', vendorId: vendor.id })} aria-current={here ? 'page' : undefined} className={row(here)}>
              <span className="min-w-0">
                <span className="block leading-tight">{vendor.name}</span>
                <span className={cx('block text-[0.8125rem] font-medium leading-tight', here ? 'text-white/80' : 'text-ink-3')}>{shopLine(vendor, maintenance)}</span>
              </span>
            </button>
            {showing &&
              sections.map((c) => {
                const active = page.name === 'category' && page.vendorId === vendor.id && page.section === c.id;
                return (
                  <button key={c.id} type="button" onClick={() => go({ name: 'category', vendorId: vendor.id, section: c.id })} aria-current={active ? 'page' : undefined} className={cx(row(active), '!min-h-11 !text-[0.875rem]')}>
                    <span className="min-w-0">{cleanLabel(c.name)}</span> <span className={active ? 'text-white/80' : 'text-ink-3'}>{c.items.length}</span>
                  </button>
                );
              })}
          </div>
        );
      })}
    </nav>
  );
}

function Order() {
  const items = useCart((s) => s.items);
  const step = useCart((s) => s.step);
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
    <aside aria-label={t('Your order')} className="sticky top-[96px] self-start">
      <section className="rounded-[22px] border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[1.375rem] font-extrabold text-ink">{t('Your order')}</h2>
          <span className="text-[0.8125rem] text-ink-3">{t('Pickup')}</span>
        </div>
        {list.length === 0 ? (
          <p className="py-8 text-center text-[0.875rem] text-ink-3">{t('Add a dish and it shows up here.')}</p>
        ) : (
          <>
            <ul className="mt-3 space-y-3">
              {list.map((i) => (
                <li key={i.id} className="flex items-center gap-3">
                  {photo(i.vendorId, i.itemId) ? <img src={photo(i.vendorId, i.itemId)!} alt="" className="h-12 w-12 shrink-0 rounded-[10px] object-cover" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-[10px] bg-surface-2" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.9062rem] font-extrabold leading-tight text-ink [overflow-wrap:anywhere]">{i.name}</p>
                    <p className="text-[0.8125rem] leading-tight text-ink-3 [overflow-wrap:anywhere]">{i.note || formatPaise(i.pricePaise)}</p>
                  </div>
                  <div className="flex h-11 items-center rounded-[10px] border-[1.5px] border-ink">
                    <button type="button" aria-label={t('One less {dish}', { dish: i.name })} onClick={() => step(i.id, -1)} className="pressable grid h-11 w-9 place-items-center">
                      <Minus className="h-3.5 w-3.5" strokeWidth={3} />
                    </button>
                    <span className="w-5 text-center text-[0.875rem] font-extrabold tabular-nums">{i.qty}</span>
                    <button type="button" aria-label={t('One more {dish}', { dish: i.name })} onClick={() => step(i.id, 1)} className="pressable grid h-11 w-9 place-items-center">
                      <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-[0.8438rem] text-ink-2">
              <div className="flex justify-between"><dt>{t('Dish prices ({n}), GST included', { n: dishes })}</dt><dd className="tabular-nums">{formatPaise(totals.subtotalPaise)}</dd></div>
              {totals.platformFeePaise > 0 && <div className="flex justify-between"><dt>{t('Qrave fee')} · {formatPaise(config.platformFeePaise)} × {count(dishes, 'dish', 'dishes')}</dt><dd className="tabular-nums">{formatPaise(totals.platformFeePaise)}</dd></div>}
              <div className="flex items-baseline justify-between pt-2 text-ink"><dt className="text-[1rem] font-extrabold">{t('To pay')}</dt><dd className="font-display text-[1.625rem] font-extrabold tabular-nums">{formatPaise(totals.totalPaise)}</dd></div>
            </dl>
            <button type="button" onClick={() => show('cart')} className="pressable mt-4 min-h-[56px] w-full px-3 rounded-[16px] bg-accent text-[1.0625rem] font-extrabold text-ink shadow-[0_3px_0_rgb(var(--ink))]">
              {t('View cart')} · {formatPaise(totals.totalPaise)}
            </button>
          </>
        )}
      </section>
    </aside>
  );
}
