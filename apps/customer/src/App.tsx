import { DetailsSheet } from './features/auth/DetailsSheet';
import { LoginSheet } from './features/auth/LoginSheet';
import { CouponSheet } from './features/coupons/CouponSheet';
import { SwipeNav } from './features/nav/SwipeNav';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { warmAuthWhenIdle } from './lib/firebase';

import { CartBar } from './features/cart/CartBar';
import { useOrderAlerts } from './features/tracking/useActiveOrder';
import { useCheckoutRecovery } from './features/checkout/useCheckout';
import { useDish } from './features/menu/dishStore';
import { HomeScreen } from './features/home/HomeScreen';
import { DesktopFrame } from './features/layout/DesktopFrame';
import { BottomNav } from './features/nav/BottomNav';
import { useNav } from './features/nav/navStore';
import { SearchHost } from './features/search/SearchHost';
import { useAuth } from './lib/authStore';
import { startPush } from './features/notifications/push';
import { usePickupSession } from './features/session/usePickupSession';
import { useActiveOrderSync, useCatalog, useHistorySync, useInboxSync, useProfileSync, useReturnFromPayment } from './features/session/useLiveData';
import type { PickupSession } from './features/session/session';
import { ActiveOrderBar } from './features/tracking/ActiveOrderBar';
import { AppToaster } from './features/ui/AppToaster';
import { OfflineBanner } from './features/ui/OfflineBanner';
import { ReloadGate } from './features/ui/Reload';
import { NoticeBanner } from './features/ui/NoticeBanner';
import { useUi } from './features/ui/uiStore';
import { titleNews, titlePage, useAnnouncement } from './lib/announce';
import { t } from './lib/i18n';

// A shop's full menu is its own chunk: Home is what loads first.
const MenuScreen = lazy(() => import('./features/menu/MenuScreen'));
const CategoryScreen = lazy(() => import('./features/category/CategoryScreen'));

// The account hub is its own chunk: it loads the first time a diner opens their account.
const AccountHub = lazy(() => import('./features/account/AccountHub'));
// Tracking opens on purpose, after paying, so it loads on first open. The login, details and coupon sheets stay in the
// first load: mounting them already open broke the sign-in and coupon journeys (see e2e I, J and L).
const TrackingSheet = lazy(() => import('./features/tracking/TrackingSheet').then((m) => ({ default: m.TrackingSheet })));
const DishSheet = lazy(() => import('./features/menu/DishSheet'));
const LookSheet = lazy(() => import('./features/ui/LookSheet'));
const SharedTokenPage = lazy(() => import('./features/tracking/SharedTokenPage'));
const CartSheet = lazy(() => import('./features/cart/CartSheet').then((m) => ({ default: m.CartSheet })));

/** Mounts a sheet's code the first time it is asked for, so Home loads without it. */
function OnFirstOpen({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  return wanted ? <Suspense fallback={null}>{children}</Suspense> : null;
}

function LazyAccountHub({ session }: { session: PickupSession | null }) {
  const open = useUi((s) => s.open.account);
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  if (!wanted) return null;
  return (
    <Suspense fallback={null}>
      <AccountHub session={session} />
    </Suspense>
  );
}

/** A friend's shared token is a page of its own: no menu, no cart, nothing about whoever sent it. */
export default function App() {
  const [shared, setShared] = useState(isShared);
  useEffect(() => {
    const on = () => setShared(isShared());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return shared ? (
    <Suspense fallback={null}>
      <SharedTokenPage />
    </Suspense>
  ) : (
    <Site />
  );
}
const isShared = () => window.location.hash.startsWith('#/token/');

function Site() {
  useCatalog();
  useActiveOrderSync();
  useHistorySync();
  useProfileSync();
  useInboxSync();
  useReturnFromPayment();
  useCheckoutRecovery();
  useOrderAlerts();
  const uid = useAuth((s) => s.user?.uid ?? null);

  useEffect(() => {
    warmAuthWhenIdle();
    // A tap on an offer notification lands on /?inbox=…: open the account at the inbox.
    const params = new URLSearchParams(window.location.search);
    if (params.has('inbox')) {
      useUi.getState().showHub('inbox');
      params.delete('inbox');
      const rest = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
    }
  }, []);

  useEffect(() => startPush(uid), [uid]);

  return <WebApp />;
}

/** The website: straight to the menu, with every shop one tab away; ordering needs an account. */
function WebApp() {
  const session = usePickupSession();
  const page = useNav((s) => s.page);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const where = page.name === 'home' ? '' : `${page.vendorId ?? ''}|${page.section ?? ''}`;
  useEffect(() => {
    if (page.name === 'home') titlePage('');
    // A new page starts at its beginning for a screen reader too; the first load leaves focus where the browser put it.
    if (!first.current) main.current?.focus({ preventScroll: true });
    first.current = false;
  }, [page.name, where]);
  return (
    <div className="min-h-[100dvh]">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-[14px] focus:bg-ink focus:px-5 focus:py-3 focus:font-bold focus:text-white">
        {t('Skip to the menu')}
      </a>
      <Spoken />
      <NoticeBanner />
      <SwipeNav>
      <DesktopFrame>
      <main id="main" ref={main} tabIndex={-1} className="outline-none">
      {page.name === 'home' ? (
        <HomeScreen />
      ) : page.name === 'category' ? (
        <Suspense fallback={null}>
          <CategoryScreen key={`${page.vendorId}|${page.section}`} vendorId={page.vendorId} section={page.section} />
        </Suspense>
      ) : (
        <Suspense fallback={null}>
          <MenuScreen key={`${page.vendorId ?? ''}|${page.section ?? ''}|${page.underPaise ?? ''}`} target={page} />
        </Suspense>
      )}
      </main>
      </DesktopFrame>
      </SwipeNav>
      <BottomNav />
      <Layers session={session} />
    </div>
  );
}

/** The one line a screen reader listens to. Emptied and refilled, so the same words twice are read twice. */
function Spoken() {
  const { text, n } = useAnnouncement();
  return (
    <div role="status" aria-live="polite" className="sr-only">
      <span key={n}>{text}</span>
    </div>
  );
}

/** Bars and sheets over every page. */
function Layers({ session }: { session: PickupSession | null }) {
  const cartOpen = useUi((s) => s.open.cart);
  const dishOpen = useDish((s) => s.open);
  const trackingOpen = useUi((s) => s.open.tracking);
  const lookOpen = useUi((s) => s.open.look);
  // Once the diner is looking at the order, the tab stops shouting about it.
  useEffect(() => {
    if (!trackingOpen) return;
    const seen = () => document.visibilityState === 'visible' && titleNews(null);
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [trackingOpen]);
  return (
    <>
      <ActiveOrderBar />
      <SearchHost />
      <CartBar />
      <OnFirstOpen open={cartOpen}>
        <CartSheet />
      </OnFirstOpen>
      <OnFirstOpen open={dishOpen}>
        <DishSheet />
      </OnFirstOpen>
      <OnFirstOpen open={trackingOpen}>
        <TrackingSheet session={session} />
      </OnFirstOpen>
      <OnFirstOpen open={lookOpen}>
        <LookSheet />
      </OnFirstOpen>
      <LoginSheet session={session} />
      <DetailsSheet session={session} />
      <CouponSheet />
      <LazyAccountHub session={session} />
      <OfflineBanner />
      <ReloadGate />
      <AppToaster />
    </>
  );
}
