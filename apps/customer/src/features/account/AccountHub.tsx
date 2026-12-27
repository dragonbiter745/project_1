import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, CircleHelp, Eraser, Gift, Heart, Inbox, Languages, LockKeyhole, LogOut, Radio, TicketPercent, UserRound, Wallet } from 'lucide-react';
import { type CustomerRecord } from '@foodcourt/shared';
import { Button, ConfirmSheet, lockScroll, unlockScroll } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { LANGS, count, t, useLang } from '../../lib/i18n';
import { useLocal } from '../../lib/store';
import { notifyError } from '../../lib/toast';
import { signOutToGuest } from '../auth/account';
import { useProfile } from '../auth/profileStore';
import type { PickupSession } from '../session/session';
import { useUi } from '../ui/uiStore';
import { LegalLinks } from '../ui/LegalLinks';
import { Avatar } from './Avatar';
import { HubContext, track, useHub, useInbox, useMyOrders, useMyProfile, useVendorNames, type Hub, type Route } from './data';
import { LookChoices } from '../ui/LookSheet';
import { Group, Panel, Row, isLive, isPaid, shortOrderNo } from './hubParts';
import { CouponsScreen, FavouritesScreen, HelpScreen, InboxScreen, NotificationsScreen, PaymentsScreen, PointsScreen, PrivacyScreen, ProfileScreen } from './MoreScreens';
import { OrderCard, OrderDetailScreen, OrdersScreen, ReceiptScreen } from './OrdersScreens';

const EXIT_MS = 300;

/* @translated */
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
  look: 'Language and text size',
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
    case 'look':
      return <LookScreen />;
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
export default function AccountHub({ session }: { session: PickupSession | null }) {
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
    const timer = setTimeout(() => setStack([]), EXIT_MS);
    return () => clearTimeout(timer);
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
        <Panel key={e.key} open={e.open} title={t(TITLES[e.route.name])} onBack={i === 0 ? closeHub : back} close={i === 0}>
          <Screen route={e.route} />
        </Panel>
      ))}
    </HubContext.Provider>,
    document.body
  );
}

function LookScreen() {
  return <LookChoices before={() => useUi.getState().hide('account')} />;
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
  const lang = useLang((s) => s.lang);
  const [clearing, setClearing] = useState(false);
  const active = orders.find((o) => isLive(o));
  const name = profile?.name || details?.name || user?.name || t('Guest');

  const signOut = async () => {
    setSigningOut(true);
    try {
      await signOutToGuest();
    } catch {
      setSigningOut(false);
      notifyError(t("Couldn't sign out"), { description: t('Check your connection and try again.') });
    }
  };

  const points = profile?.pointsBalance ?? 0;
  const recent = orders.slice(0, 4);
  const tile = 'pressable flex flex-col items-center gap-2 rounded-[18px] border border-line bg-surface px-2 py-4 text-[0.875rem] font-extrabold text-ink';

  return (
    <>
      {member ? (
        <section className="enter-up flex items-center gap-4 rounded-[22px] bg-[rgb(var(--plum))] p-4 text-[rgb(var(--plum-ink))]">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent font-display text-[1.5rem] font-extrabold text-ink">{name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[1.25rem] font-extrabold tracking-tight">{name}</p>
            <p className="truncate text-[0.8125rem] opacity-75">{user?.email}</p>
          </div>
          {loyalty ? (
            <button type="button" onClick={() => push({ name: 'points' })} className="pressable shrink-0 text-right">
              <span className="block font-display text-[1.5rem] font-extrabold tabular-nums text-[#FFB27A]">{points}</span>
              <span className="block text-[0.75rem] opacity-75">{t('Qrave points')}</span>
            </button>
          ) : (
            <button type="button" onClick={() => push({ name: 'profile' })} className="pressable shrink-0 rounded-full bg-white/10 px-4 py-2 text-[0.8125rem] font-bold">
              {t('Edit')}
            </button>
          )}
        </section>
      ) : (
        <section className="enter-up relative overflow-hidden rounded-[22px] bg-[rgb(var(--plum))] p-5 text-[rgb(var(--plum-ink))]">
          <p className="text-xl font-extrabold tracking-tight">{t("You're ordering as a guest")}</p>
          <p className="mt-1 text-sm opacity-75">{t('Sign in to keep your orders on any phone, save favourites, and get member-only coupons.')}</p>
          <button type="button" onClick={() => showLogin()} className="pressable mt-4 inline-flex h-11 items-center rounded-full bg-accent px-5 text-base font-extrabold text-ink">
            {t('Sign in or create account')}
          </button>
        </section>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <button type="button" className={tile} onClick={() => push({ name: 'favourites' })}>
          <Heart className="h-5 w-5 text-accent-ink" />{' '}{t('Favourites')}
        </button>
        <button type="button" className={tile} onClick={() => push({ name: 'coupons' })}>
          <TicketPercent className="h-5 w-5 text-accent-ink" />{' '}{t('Coupons')}
        </button>
        <button type="button" className={tile} onClick={() => push({ name: 'help' })}>
          <CircleHelp className="h-5 w-5 text-accent-ink" />{' '}{t('Help')}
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
            <span className="block text-base font-semibold">{t('Order {no} is in the kitchen', { no: shortOrderNo(active.id) })}</span>
            <span className="block text-sm opacity-85">{t('Tap to track it live')}</span>
          </span>
          <Radio className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        </button>
      )}

      <section className="mt-6" aria-label={t('Your orders')}>
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="font-display text-[1.5rem] font-extrabold text-ink">{t('Your orders')}</h3>
          {recent.length > 0 && (
            <button type="button" onClick={() => push({ name: 'orders' })} className="min-h-11 px-1 text-[0.875rem] font-bold text-accent-ink">
              {orderCount > recent.length ? t('See all {n}', { n: orderCount }) : t('See all')}
            </button>
          )}
        </div>
        {recent.length === 0 ? (
          <p className="rounded-[18px] border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{t('Receipts, refunds and reorders show up here after your first order.')}</p>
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
            label={t('Inbox')}
            detail={inbox.length === 0 ? t('Offers and news from the court') : inbox[0]!.title}
            badge={unread > 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-accent">{unread}</span> : undefined}
            onClick={() => push({ name: 'inbox' })}
          />
        </Group>
      )}

      <Group title={t('Money')} className="mt-6">
        <Row icon={Wallet} label={t('Payments and refunds')} detail={t('How you paid, refund status')} onClick={() => push({ name: 'payments' })} />
        {loyalty && member && <Row icon={Gift} label={t('Qrave points')} detail={t('{n} points', { n: profile?.pointsBalance ?? 0 })} onClick={() => push({ name: 'points' })} />}
      </Group>

      <Group title={t('Settings')} className="mt-6">
        {member && <Row icon={UserRound} label={t('Profile and preferences')} detail={t('Name on tokens, mobile, veg only')} onClick={() => push({ name: 'profile' })} />}
        <Row icon={Languages} label={t('Language and text size')} detail={LANGS.find((l) => l.key === lang)!.name} onClick={() => push({ name: 'look' })} />
        <Row icon={BellRing} label={t('Notifications')} detail={t('Order updates and offers')} onClick={() => push({ name: 'notifications' })} />
        <Row icon={CircleHelp} label={t('Help and support')} detail={t('Refunds, tokens, problems with an order')} onClick={() => push({ name: 'help' })} />
        {member && <Row icon={LockKeyhole} label={t('Privacy and account')} detail={t('Download or delete your data')} onClick={() => push({ name: 'privacy' })} />}
      </Group>

      {member && (
        <Button variant="danger" block className="mt-6" loading={signingOut} icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>
          {t('Sign out')}
        </Button>
      )}
      {!member && orders.length > 0 && (
        <div className="mt-6 rounded-card bg-surface p-4 ring-1 ring-inset ring-line/70">
          <p className="text-[0.9375rem] font-semibold text-ink">{t("Is this somebody else's phone?")}</p>
          <p className="mt-1 text-[0.875rem] leading-snug text-ink-2">{t('Clear it when you are done, so the next person does not see your name, number or orders.')}</p>
          <Button variant="outline" block className="mt-3" icon={<Eraser className="h-4 w-4" />} onClick={() => setClearing(true)}>
            {t('Clear this phone')}
          </Button>
        </div>
      )}
      <ConfirmSheet
        open={clearing}
        onClose={() => setClearing(false)}
        title={t('Clear this phone?')}
        body={active ? t('You still have food on the way. After this, this phone cannot show your token. Write it down or share it first.') : t('Your orders, receipts, name and number are taken off this phone. You cannot get them back here.')}
        yes={t('Clear this phone')}
        no={t('Go back')}
        busy={signingOut}
        onYes={() => void signOut()}
      />
      <LegalLinks className="mt-8" />
    </>
  );
}
