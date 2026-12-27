import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, CircleHelp, Gift, Heart, Inbox, LockKeyhole, LogOut, Radio, ReceiptText, TicketPercent, UserRound, Wallet } from 'lucide-react';
import { type CustomerRecord } from '@foodcourt/shared';
import { Button, lockScroll, unlockScroll } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { useLocal } from '../../lib/store';
import { notifyError } from '../../lib/toast';
import { signOutToGuest } from '../auth/account';
import { useProfile } from '../auth/profileStore';
import type { TableSession } from '../session/useTableSession';
import { useUi } from '../ui/uiStore';
import { LegalLinks } from '../ui/LegalLinks';
import { Avatar } from './Avatar';
import { HubContext, track, useHub, useInbox, useMyOrders, useMyProfile, useVendorNames, type Hub, type Route } from './data';
import { Group, Panel, Row, isLive, isPaid, shortOrderNo } from './hubParts';
import { CouponsScreen, FavouritesScreen, HelpScreen, InboxScreen, NotificationsScreen, PaymentsScreen, PointsScreen, PrivacyScreen, ProfileScreen } from './MoreScreens';
import { OrderCard, OrderDetailScreen, OrdersScreen, ReceiptScreen } from './OrdersScreens';

const EXIT_MS = 300;

const TITLES: Record<Route['name'], string> = {
  home: 'You',
  inbox: 'Inbox',
  orders: 'Your orders',
  order: 'Order details',
  receipt: 'Receipt',
  favourites: 'Favourites',
  coupons: 'Coupons',
  payments: 'Payments and refunds',
  points: 'Qrave points',
  notifications: 'Notifications',
  profile: 'Profile and preferences',
  help: 'Help and support',
  privacy: 'Privacy and account',
};

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'inbox':
      return <InboxScreen />;
    case 'orders':
      return <OrdersScreen />;
    case 'order':
      return <OrderDetailScreen id={route.id} />;
    case 'receipt':
      return <ReceiptScreen id={route.id} />;
    case 'favourites':
      return <FavouritesScreen />;
    case 'coupons':
      return <CouponsScreen />;
    case 'payments':
      return <PaymentsScreen />;
    case 'points':
      return <PointsScreen />;
    case 'notifications':
      return <NotificationsScreen />;
    case 'profile':
      return <ProfileScreen />;
    case 'help':
      return <HelpScreen />;
    case 'privacy':
      return <PrivacyScreen />;
  }
}

interface Entry {
  key: number;
  route: Route;
  open: boolean;
}

/** The account hub: a stack of full-screen pages over the menu, like a native app's account tab. */
export default function AccountHub({ session }: { session: TableSession | null }) {
  const open = useUi((s) => s.open.account);
  const hide = useUi((s) => s.hide);
  const [stack, setStack] = useState<Entry[]>([]);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const nextKey = useRef(0);

  useEffect(() => {
    if (open) {
      const start = useUi.getState().hubStart;
      setStack([
        { key: nextKey.current++, route: { name: 'home' }, open: true },
        ...(useUi.getState().hubReceipt ? [{ key: nextKey.current++, route: { name: 'receipt', id: useUi.getState().hubReceipt! } as Route, open: true }] : []),
        ...(start === 'inbox' ? [{ key: nextKey.current++, route: { name: 'inbox' } as Route, open: true }] : []),
      ]);
      useUi.setState({ hubStart: null, hubReceipt: null });
      lockScroll();
      return () => unlockScroll();
    }
    setStack((s) => s.map((e) => ({ ...e, open: false })));
    const t = setTimeout(() => setStack([]), EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);

  const closeHub = useCallback(() => hide('account'), [hide]);
  const push = useCallback((route: Route) => setStack((s) => [...s, { key: nextKey.current++, route, open: true }]), []);
  const back = useCallback(() => {
    const showing = stackRef.current.filter((e) => e.open);
    const top = showing[showing.length - 1];
    if (!top || showing.length <= 1) {
      hide('account');
      return;
    }
    setStack((s) => s.map((e) => (e.key === top.key ? { ...e, open: false } : e)));
    setTimeout(() => setStack((s) => s.filter((e) => e.key !== top.key)), EXIT_MS);
  }, [hide]);

  const hub = useMemo<Hub>(() => ({ session, push, back, closeHub }), [session, push, back, closeHub]);
  if (stack.length === 0) return null;

  return createPortal(
    <HubContext.Provider value={hub}>
      {stack.map((e, i) => (
        <Panel key={e.key} open={e.open} title={TITLES[e.route.name]} onBack={i === 0 ? closeHub : back} close={i === 0}>
          <Screen route={e.route} />
        </Panel>
      ))}
    </HubContext.Provider>,
    document.body
  );
}

function Home() {
  const { push, closeHub } = useHub();
  const user = useAuth((s) => s.user);
  const member = Boolean(user?.member);
  const profile = useMyProfile();
  const details = useProfile((s) => s.profile);
  const orders = useMyOrders();
  const names = useVendorNames();
  const loyalty = useLocal((s) => s.config.flags.loyaltyEnabled);
  const showLogin = useUi((s) => s.showLogin);
  const [signingOut, setSigningOut] = useState(false);
  const inbox = useInbox();
  const unread = inbox.filter((m) => !m.readAt).length;

  // The server's summary counts every order ever; the loaded orders are the fallback.
  const [summary, setSummary] = useState<CustomerRecord | null>(null);
  useEffect(() => {
    if (!user?.uid) return;
    let live = true;
    void import('@foodcourt/firebase-client/live')
      .then((l) => l.fetchMySummary(user.uid))
      .then((s) => live && setSummary(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user?.uid]);
  const paid = useMemo(() => orders.filter(isPaid), [orders]);
  const orderCount = Math.max(summary?.orders ?? 0, paid.length);
  const spent = summary && summary.orders >= paid.length ? summary.spendPaise : paid.reduce((n, o) => n + o.totals.totalPaise, 0);
  const usual = useMemo(() => {
    const count = new Map<string, number>();
    if (summary?.byVendor) for (const [v, s] of Object.entries(summary.byVendor)) count.set(v, s.orders);
    else for (const o of paid) for (const i of o.items) count.set(i.vendorId, (count.get(i.vendorId) ?? 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? names[top[0]] ?? null : null;
  }, [summary, paid, names]);
  const active = orders.find((o) => isLive(o));
  const name = profile?.name || details?.name || user?.name || 'Guest';

  const signOut = async () => {
    setSigningOut(true);
    try {
      await signOutToGuest();
    } catch {
      setSigningOut(false);
      notifyError("Couldn't sign out", { description: 'Check your connection and try again.' });
    }
  };

  const points = profile?.pointsBalance ?? 0;
  const recent = orders.slice(0, 4);
  const tile = 'pressable flex flex-col items-center gap-2 rounded-[18px] border border-line bg-surface px-2 py-4 text-[14px] font-extrabold text-ink';

  return (
    <>
      {member ? (
        <section className="enter-up flex items-center gap-4 rounded-[22px] bg-[rgb(var(--plum))] p-4 text-[rgb(var(--plum-ink))]">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent font-display text-[24px] font-extrabold text-ink">{name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[20px] font-extrabold tracking-tight">{name}</p>
            <p className="truncate text-[13px] opacity-75">{user?.email}</p>
          </div>
          {loyalty ? (
            <button type="button" onClick={() => push({ name: 'points' })} className="pressable shrink-0 text-right">
              <span className="block font-display text-[24px] font-extrabold tabular-nums text-[#FFB27A]">{points}</span>
              <span className="block text-[11.5px] opacity-75">Qrave points</span>
            </button>
          ) : (
            <button type="button" onClick={() => push({ name: 'profile' })} className="pressable shrink-0 rounded-full bg-white/10 px-4 py-2 text-[13px] font-bold">
              Edit
            </button>
          )}
        </section>
      ) : (
        <section className="enter-up relative overflow-hidden rounded-[22px] bg-[rgb(var(--plum))] p-5 text-[rgb(var(--plum-ink))]">
          <p className="text-xl font-extrabold tracking-tight">You're ordering as a guest</p>
          <p className="mt-1 text-sm opacity-75">Sign in to keep your orders on any phone, save favourites, and get member-only coupons.</p>
          <button type="button" onClick={() => showLogin()} className="pressable mt-4 inline-flex h-11 items-center rounded-full bg-accent px-5 text-base font-extrabold text-ink">
            Sign in or create account
          </button>
        </section>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <button type="button" className={tile} onClick={() => push({ name: 'favourites' })}>
          <Heart className="h-5 w-5 text-accent-ink" /> Favourites
        </button>
        <button type="button" className={tile} onClick={() => push({ name: 'coupons' })}>
          <TicketPercent className="h-5 w-5 text-accent-ink" /> Coupons
        </button>
        <button type="button" className={tile} onClick={() => push({ name: 'help' })}>
          <CircleHelp className="h-5 w-5 text-accent-ink" /> Help
        </button>
      </div>

      {active && (
        <button
          type="button"
          onClick={() => track(active.id, closeHub)}
          className="enter-up pressable mt-3 flex w-full items-center gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-left text-surface shadow-float"
          style={{ ['--i' as string]: 2 }}
        >
          <span className="live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">Order {shortOrderNo(active.id)} is in the kitchen</span>
            <span className="block text-sm opacity-85">Tap to track it live</span>
          </span>
          <Radio className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        </button>
      )}

      <section className="mt-6" aria-label="Your orders">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="font-display text-[24px] font-extrabold text-ink">Your orders</h3>
          <button type="button" onClick={() => push({ name: 'orders' })} className="text-[13px] font-bold text-accent-ink">
            {orders.length > recent.length ? 'See all' : orderCount > 0 ? `${orderCount} in all` : ''}
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="rounded-[18px] border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">Receipts, refunds and reorders show up here after your first order.</p>
        ) : (
          <ul className="space-y-3">
            {recent.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} shops={o.items.map((i) => names[i.vendorId]).filter(Boolean).join(', ')} onOpen={() => push({ name: 'order', id: o.id })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {member && (
        <Group className="mt-6">
          <Row
            icon={Inbox}
            label="Inbox"
            detail={inbox.length === 0 ? 'Offers and news from the court' : inbox[0]!.title}
            badge={unread > 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-accent">{unread}</span> : undefined}
            onClick={() => push({ name: 'inbox' })}
          />
        </Group>
      )}

      <Group title="Money" className="mt-6">
        <Row icon={Wallet} label="Payments and refunds" detail="How you paid, refund status" onClick={() => push({ name: 'payments' })} />
        {loyalty && member && <Row icon={Gift} label="Qrave points" detail={`${profile?.pointsBalance ?? 0} points`} onClick={() => push({ name: 'points' })} />}
      </Group>

      <Group title="Settings" className="mt-6">
        {member && <Row icon={UserRound} label="Profile and preferences" detail="Name on tokens, mobile, veg only" onClick={() => push({ name: 'profile' })} />}
        <Row icon={BellRing} label="Notifications" detail="Order updates and offers" onClick={() => push({ name: 'notifications' })} />
        <Row icon={CircleHelp} label="Help and support" detail="Refunds, tokens, problems with an order" onClick={() => push({ name: 'help' })} />
        {member && <Row icon={LockKeyhole} label="Privacy and account" detail="Download or delete your data" onClick={() => push({ name: 'privacy' })} />}
      </Group>

      {member && (
        <Button variant="danger" block className="mt-6" loading={signingOut} icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>
          Sign out
        </Button>
      )}
      <LegalLinks className="mt-8" />
    </>
  );
}

function Stat({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="min-w-0 rounded-card bg-surface px-3 py-3 ring-1 ring-inset ring-line/70">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={small ? 'mt-1 truncate text-sm font-semibold text-ink' : 'mt-0.5 truncate text-lg font-semibold tabular-nums tracking-tight text-ink'}>{value}</dd>
    </div>
  );
}
