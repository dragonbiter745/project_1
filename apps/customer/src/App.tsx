import { DetailsSheet } from './features/auth/DetailsSheet';
import { LoginSheet } from './features/auth/LoginSheet';
import { CouponSheet } from './features/coupons/CouponSheet';
import { SwipeNav } from './features/nav/SwipeNav';
import { Suspense, lazy, useEffect, useState } from 'react';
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
import type { TableSession } from './features/session/useTableSession';
import { ActiveOrderBar } from './features/tracking/ActiveOrderBar';
import { AppToaster } from './features/ui/AppToaster';
import { OfflineBanner } from './features/ui/OfflineBanner';
import { ReloadGate } from './features/ui/Reload';
import { useUi } from './features/ui/uiStore';

// A shop's full menu is its own chunk: Home is what loads first.
const MenuScreen = lazy(() => import('./features/menu/MenuScreen'));
const CategoryScreen = lazy(() => import('./features/category/CategoryScreen'));

// The account hub is its own chunk: it loads the first time a diner opens their account.
const AccountHub = lazy(() => import('./features/account/AccountHub'));
// Tracking opens on purpose, after paying, so it loads on first open. The login, details and coupon sheets stay in the
// first load: mounting them already open broke the sign-in and coupon journeys (see e2e I, J and L).
const TrackingSheet = lazy(() => import('./features/tracking/TrackingSheet').then((m) => ({ default: m.TrackingSheet })));
const DishSheet = lazy(() => import('./features/menu/DishSheet'));
const CartSheet = lazy(() => import('./features/cart/CartSheet').then((m) => ({ default: m.CartSheet })));

/** Mounts a sheet's code the first time it is asked for, so Home loads without it. */
function OnFirstOpen({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  return wanted ? <Suspense fallback={null}>{children}</Suspense> : null;
}

function LazyAccountHub({ session }: { session: TableSession | null }) {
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

export default function App() {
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
  return (
    <div className="min-h-[100dvh]">
      <SwipeNav>
      <DesktopFrame>
      {page.name === 'home' ? (
        <HomeScreen />
      ) : page.name === 'category' ? (
        <Suspense fallback={null}>
          <CategoryScreen key={`${page.vendorId}|${page.section}`} vendorId={page.vendorId} section={page.section} />
        </Suspense>
      ) : (
        <Suspense fallback={null}>
          <MenuScreen key={`${page.vendorId ?? ''}|${page.section ?? ''}|${page.underPaise ?? ''}`} session={session} web target={page} />
        </Suspense>
      )}
      </DesktopFrame>
      </SwipeNav>
      <BottomNav />
      <Layers session={session} />
    </div>
  );
}

/** Bars and sheets shared by both ways of ordering. */
function Layers({ session }: { session: TableSession | null }) {
  const cartOpen = useUi((s) => s.open.cart);
  const dishOpen = useDish((s) => s.open);
  const trackingOpen = useUi((s) => s.open.tracking);
  return (
    <>
      <ActiveOrderBar />
      <SearchHost />
      <CartBar />
      <OnFirstOpen open={cartOpen}>
        <CartSheet session={session} />
      </OnFirstOpen>
      <OnFirstOpen open={dishOpen}>
        <DishSheet />
      </OnFirstOpen>
      <OnFirstOpen open={trackingOpen}>
        <TrackingSheet session={session} />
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
