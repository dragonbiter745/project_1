import { Home, Receipt, Search, Store } from 'lucide-react';
import { FloatingTabBar, type FloatingTab } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { t } from '../../lib/i18n';
import { jsonEqual, useLocal } from '../../lib/store';
import { useCart } from '../cart/cartStore';
import { useOrderHistory } from '../history/orderHistory';
import { openSearch } from '../search/SearchHost';
import { useUi } from '../ui/uiStore';
import { useNav } from './navStore';

const SIX_HOURS = 6 * 3_600_000;
const PAID = new Set(['PAID', 'COMPLETED', 'PARTIALLY_REFUNDED']);

// The account screens load on first open; the shortcuts fetch them only when tapped, so the first load stays small.
const trackOrder = (id: string) => void import('../account/data').then((m) => m.track(id));
const reorderLast = (id: string) =>
  void import('../account/data').then((m) => {
    const o = m.orderById(id);
    if (o) m.reorder(o);
  });

const atTop = () => window.scrollY < 40;
const toTop = () => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/**
 * Home, Shops, Search and Orders as a floating pill at the bottom of the phone. It tucks away while the menu scrolls
 * down and returns on scroll up. Tapping the tab you are on scrolls to the top, then goes back to that tab's start.
 * Orders carries a badge while an order is cooking, and holding it offers "Track" and "Reorder".
 */
export function BottomNav() {
  const page = useNav((s) => s.page);
  const go = useNav((s) => s.go);
  const showHub = useUi((s) => s.showHub);
  const searching = useUi((s) => s.open.search);
  const uid = useAuth((s) => s.user?.uid);
  const historyIds = useOrderHistory((s) => s.orderIds);
  const openIds = useCart((s) => s.openOrderIds);
  const { live, last } = useLocal((s) => {
    const ids = new Set(historyIds);
    const mine = Object.values(s.orders)
      .filter((o) => o.uid === uid || ids.has(o.id))
      .sort((a, b) => b.createdAt - a.createdAt);
    return {
      live: mine.filter((o) => (o.status === 'PAID' || (o.status === 'PARTIALLY_REFUNDED' && openIds.includes(o.id))) && Date.now() - o.createdAt < SIX_HOURS).map((o) => o.id),
      last: mine.find((o) => PAID.has(o.status) && o.items.length > 0)?.id,
    };
  }, jsonEqual);

  const shortcuts: FloatingTab['shortcuts'] = [];
  if (live[0]) shortcuts.push({ label: t('Track my order'), run: () => trackOrder(live[0]!) });
  if (last) shortcuts.push({ label: t('Order the last one again'), run: () => reorderLast(last) });

  const tabs: FloatingTab[] = [
    { key: 'home', label: t('Home'), icon: Home, motion: 'bounce' },
    { key: 'shop', label: t('Shops'), icon: Store, motion: 'swing' },
    { key: 'search', label: t('Search'), icon: Search, motion: 'wiggle' },
    { key: 'orders', label: t('Orders'), icon: Receipt, motion: 'print', badge: live.length || false, shortcuts },
  ];
  const active = page.name === 'home' ? 'home' : 'shop';

  const select = (key: string) => {
    if (key === 'search') return openSearch();
    if (key === 'orders') return showHub();
    if (key === 'home') {
      if (page.name !== 'home') return go({ name: 'home' });
      return atTop() ? undefined : toTop();
    }
    // Shops: scroll up first; at the top, a section page goes back to the whole menu.
    if (page.name === 'shop') return atTop() ? undefined : toTop();
    if (page.name === 'category' && atTop()) return go({ name: 'shop', vendorId: page.vendorId });
    if (page.name === 'category') return toTop();
    go({ name: 'shop' });
  };

  return (
    <div className="md:hidden">
      <FloatingTabBar tabs={tabs} active={active} onSelect={select} label={t('Main menu')} suppressed={searching} />
    </div>
  );
}
