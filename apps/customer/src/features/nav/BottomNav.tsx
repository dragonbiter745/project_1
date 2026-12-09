import { Home, Search, Store, Receipt } from 'lucide-react';
import { cx } from '../../lib/format';
import { useUi } from '../ui/uiStore';
import { openSearch } from '../search/SearchHost';
import { useNav } from './navStore';

const ICON = { className: 'h-[22px] w-[22px]', strokeWidth: 2 } as const;

/** Home, Shops, Search and Orders, pinned to the bottom of the phone. The cart bar sits just above it. */
export function BottomNav() {
  const page = useNav((s) => s.page);
  const go = useNav((s) => s.go);
  const showHub = useUi((s) => s.showHub);
  const item = (on: boolean) =>
    cx('pressable flex min-w-16 flex-col items-center justify-center gap-0.5 text-[11px]', on ? 'font-extrabold text-[#C2410C]' : 'font-semibold text-ink-2');
  return (
    <nav
      aria-label="Main"
      className="safe-bottom fixed inset-x-0 bottom-0 z-float mx-auto max-w-md px-3 pb-2.5 md:hidden"
    >
      <div className="flex h-14 justify-around rounded-[18px] border border-line bg-surface">
        <button type="button" className={item(page.name === 'home')} aria-current={page.name === 'home' ? 'page' : undefined} onClick={() => go({ name: 'home' })}>
          <Home {...ICON} fill={page.name === 'home' ? 'rgb(var(--accent))' : 'none'} />
          Home
        </button>
        <button type="button" className={item(page.name === 'shop')} aria-current={page.name === 'shop' ? 'page' : undefined} onClick={() => go({ name: 'shop' })}>
          <Store {...ICON} />
          Shops
        </button>
        <button type="button" className={item(false)} onClick={openSearch}>
          <Search {...ICON} />
          Search
        </button>
        <button type="button" className={item(false)} onClick={() => showHub()}>
          <Receipt {...ICON} />
          Orders
        </button>
      </div>
    </nav>
  );
}
