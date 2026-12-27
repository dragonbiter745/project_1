import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { House, MessageSquareWarning, Settings2, Star, UtensilsCrossed, Wallet, type LucideIcon } from 'lucide-react';
import { connectVendor, whenVisible } from '@foodcourt/firebase-client/live';
import type { StaffUser } from '@foodcourt/firebase-client/staff';
import { AnnouncementBar } from '@foodcourt/finance-ui/announcements';
import { Complaints, useComplaints } from '@foodcourt/finance-ui/complaints';
import { BrandMark, Monogram, Skeleton, cx } from '@foodcourt/ui';
import { useLocal } from '../lib/store';
import { Home } from '../home/Home';
import { More } from '../more/More';
import { Menu } from '../menu/Menu';
import { Special } from '../special/Special';

const Money = lazy(() => import('../finance/Money'));

type Tab = 'home' | 'menu' | 'finance' | 'complaints' | 'special' | 'more';

const TABS: Array<{ key: Tab; label: string; icon: LucideIcon; /** Left out of the phone's bottom bar (reached from Home). */ rail?: true }> = [
  { key: 'home', label: 'Home', icon: House },
  { key: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { key: 'finance', label: 'Money', icon: Wallet },
  { key: 'complaints', label: 'Complaints', icon: MessageSquareWarning },
  { key: 'special', label: "Today's special", icon: Star, rail: true },
  { key: 'more', label: 'Settings', icon: Settings2 },
];

const fromHash = (): Tab => {
  const h = location.hash.replace(/^#\/?/, '');
  return TABS.some((t) => t.key === h) ? (h as Tab) : 'home';
};

/**
 * Phone first: a bottom bar in thumb reach. From `lg` up the same places sit in a side rail.
 * The tab lives in the URL hash so refresh and the back button behave.
 */
export function Shell({ staff, vendorId }: { staff: StaffUser; vendorId: string }) {
  const [tab, setTab] = useState<Tab>(fromHash);
  useEffect(() => {
    const on = () => setTab(fromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  // Pauses in a background tab; the kitchen screen is the one that has to keep listening all service.
  useEffect(() => whenVisible(() => connectVendor(vendorId)), [vendorId]);

  const vendor = useLocal((s) => s.vendors.find((v) => v.id === vendorId) ?? null, (a, b) => a?.name === b?.name && a?.code === b?.code);
  const waiting = useComplaints(vendorId, 'open').rows?.length ?? 0;
  const go = (next: Tab) => {
    if (next === tab) return scrollTo({ top: 0, behavior: 'smooth' });
    location.hash = `/${next}`;
    scrollTo({ top: 0 });
  };

  const glass = 'bg-surface/85 backdrop-blur-xl';

  // Home and Menu draw their own phone header (shop avatar and title); the other tabs still use the bar.
  const own = tab === 'home' || tab === 'menu';
  let page: ReactNode;
  if (tab === 'home') page = <Home vendorId={vendorId} onOpenMoney={() => go('finance')} onOpenMenu={() => go('menu')} onOpenSpecial={() => go('special')} />;
  else if (tab === 'menu') page = <Menu vendorId={vendorId} />;
  else if (tab === 'special') page = <Special vendorId={vendorId} />;
  else if (tab === 'finance') page = <Suspense fallback={<Skeleton className="h-64 w-full rounded-sheet" />}><Money vendorId={vendorId} /></Suspense>;
  else if (tab === 'complaints')
    page = (
      <div>
        <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-ink">Complaints and refunds</h1>
        <p className="mb-5 mt-1 text-sm text-ink-2">Check what went wrong, then reply or refund. Refunds come off your payout.</p>
        <Complaints vendorId={vendorId} />
      </div>
    );
  else page = <More staff={staff} vendorId={vendorId} />;

  return (
    <div className="grain ambient min-h-[100dvh]">
      <aside className={cx('fixed inset-y-0 left-0 z-header hidden w-60 flex-col overflow-y-auto border-r border-line/70 p-4 md:flex', glass)}>
        <ShopTitle name={vendor?.name} code={vendor?.code} />
        <nav className="mt-6 space-y-1" aria-label="Shop admin">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => go(t.key)}
              aria-current={tab === t.key ? 'page' : undefined}
              className={cx(
                'flex h-11 w-full items-center gap-3 rounded-card px-3 text-sm font-semibold transition-colors',
                tab === t.key ? 'bg-accent-tint text-accent-ink' : 'text-ink-2 hover:bg-surface-2'
              )}
            >
              <t.icon className="h-5 w-5" strokeWidth={2} /> {t.label}
              {t.key === 'complaints' && waiting > 0 && <Waiting n={waiting} className="ml-auto" />}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-4 pt-6">
          <p className="rounded-card bg-surface-2 p-3.5 text-[0.8125rem] leading-snug text-ink-2">
            <b className="text-ink">Orders are handled in the kitchen app</b>, a separate site with its own login. Set its password in Settings.
          </p>
          <PoweredBy className="border-t border-line/70 pt-4" />
        </div>
      </aside>

      <header className={cx('sticky top-0 z-header border-b border-line/70 md:hidden', glass, own && 'hidden')}>
        <div className="flex items-center gap-3 px-4 py-3">
          <BrandMark size="sm" className="h-9 w-9" />
          <span aria-hidden className="h-8 w-px shrink-0 bg-line" />
          <div className="min-w-0">
            <ShopTitle name={vendor?.name} code={vendor?.code} />
          </div>
        </div>
      </header>

      <main className="px-4 pb-28 pt-5 md:ml-60 md:px-8 md:pb-16 md:pt-8">
        <div className="mx-auto max-w-[1040px]">
          <div className="-mx-4 mb-4 empty:hidden">
            <AnnouncementBar vendorId={vendorId} />
          </div>
          {page}
          {own && <PoweredBy className="mt-8 justify-center md:hidden" />}
        </div>
      </main>

      <nav
        aria-label="Shop admin"
        className={cx('fixed inset-x-0 bottom-0 z-header border-t border-line/70 pb-[env(safe-area-inset-bottom)] md:hidden', glass)}
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {TABS.filter((t) => !t.rail).map((t) => (
            <li key={t.key}>
              <button
                type="button"
                onClick={() => go(t.key)}
                aria-current={tab === t.key ? 'page' : undefined}
                className={cx('pressable relative flex h-16 w-full flex-col items-center justify-center gap-1 text-xs font-semibold', tab === t.key ? 'text-accent-ink' : 'text-ink-3')}
              >
                <t.icon className="h-6 w-6" strokeWidth={tab === t.key ? 2.4 : 1.9} />
                {t.key === 'complaints' && waiting > 0 && <Waiting n={waiting} className="absolute left-1/2 top-1.5 ml-1.5" />}
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** How many complaints nobody has answered yet. */
function Waiting({ n, className }: { n: number; className?: string }) {
  return <span className={cx('inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B3261E] px-1.5 text-[0.75rem] font-bold text-white', className)}>{n}</span>;
}

/** The Qrave mark on every shop-admin screen: "Shop admin by Qrave". */
function PoweredBy({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-center gap-2 text-[0.75rem] font-semibold text-ink-3', className)}>
      Shop admin by
      <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-6 w-auto select-none" draggable={false} />
    </div>
  );
}

function ShopTitle({ name, code }: { name?: string; code?: string }) {
  return (
    <div className="flex items-center gap-3">
      {code ? <Monogram code={code} tone="solid" /> : <BrandMark size="sm" />}
      <div className="min-w-0 leading-tight">
        <p className="truncate text-base font-semibold tracking-tight text-ink">{name ?? 'Your shop'}</p>
        <p className="text-xs font-medium text-ink-3">Shop admin</p>
      </div>
    </div>
  );
}
