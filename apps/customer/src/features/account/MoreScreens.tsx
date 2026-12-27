import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { BellRing, Download, Heart, Inbox, ShieldCheck, TicketPercent, Trash2, Wallet } from 'lucide-react';
import { formatPaise, type MenuItem, type SubOrder } from '@foodcourt/shared';
import { Button, Sheet } from '@foodcourt/ui';
import { useAuth } from '../../lib/authStore';
import { cx } from '../../lib/format';
import { said, t } from '../../lib/i18n';
import { shopLine, shopState } from '../../lib/shop';
import { useVeg } from '../../lib/veg';
import { jsonEqual, useLocal } from '../../lib/store';
import { notify, notifyError } from '../../lib/toast';
import { accountCall, rememberDetails, signOutToGuest, type AccountProfile } from '../auth/account';
import { renameSession } from '../session/session';
import { CouponTicket, applyPreview, couponTerms, useScopeText } from '../coupons/CouponSheet';
import { previewCoupon, walletCoupons, type WalletCoupon } from '../coupons/couponStore';
import { toneOfItem } from '../menu/tones';
import { ItemRow } from '../menu/ItemRow';
import { disablePush, enablePush, usePushState, type PushState } from '../notifications/push';
import { useUi } from '../ui/uiStore';
import { useHub, useInbox, useMyOrders, useMyProfile, useVendorNames } from './data';
import { Empty, Group, Pill, Switch, dayFormat, isPaid, shortOrderNo, timeFormat } from './hubParts';

const fieldClass =
  'h-12 w-full rounded-field bg-surface-2 px-3.5 text-md text-ink outline-none transition-[background-color,box-shadow] duration-150 placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:ring-accent/50 disabled:text-ink-3';

const live = () => import('@foodcourt/firebase-client/live');

function SignInFirst({ text }: { text: string }) {
  const showLogin = useUi((s) => s.showLogin);
  return (
    <Empty
      icon={ShieldCheck}
      title={t('Sign in to use this')}
      text={text}
      action={
        <Button variant="accent" onClick={() => showLogin()}>
          {t('Sign in or create account')}
        </Button>
      }
    />
  );
}

// ─── Inbox ───────────────────────────────────────────────────────────────────

const agoFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
function ago(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return t('Just now');
  if (min < 60) return t('{n} min ago', { n: min });
  if (min < 24 * 60) return t('{n} hours ago', { n: Math.floor(min / 60) });
  return agoFormat.format(ms);
}

export function InboxScreen() {
  const { closeHub, push } = useHub();
  const messages = useInbox();
  const [using, setUsing] = useState<string | null>(null);
  const unreadKey = messages.filter((m) => !m.readAt).map((m) => m.id).join(',');

  // Opening the inbox reads what is in it; the dot in the account badge clears.
  useEffect(() => {
    if (!unreadKey) return;
    const timer = setTimeout(() => {
      void live()
        .then((l) => l.markInboxRead(unreadKey.split(',')))
        .catch(() => undefined);
    }, 800);
    return () => clearTimeout(timer);
  }, [unreadKey]);

  const redeem = async (code: string) => {
    setUsing(code);
    try {
      const reason = applyPreview(await previewCoupon(code));
      if (reason) return notifyError(t('{code} does not fit this cart yet.', { code }), { description: said(reason) });
      closeHub();
      useUi.getState().show('cart');
    } catch (err) {
      notifyError(t("Couldn't use that coupon"), { description: said((err as Error).message?.replace(/^Firebase: /, '') ?? '') });
    } finally {
      setUsing(null);
    }
  };

  if (messages.length === 0) {
    return (
      <Empty
        icon={Inbox}
        title={t('Nothing here yet')}
        text={t('Offers and news from the court arrive here. Turn on offers to get them on your phone too.')}
        action={
          <Button variant="outline" onClick={() => push({ name: 'notifications' })}>
            {t('Notification settings')}
          </Button>
        }
      />
    );
  }
  return (
    <ul className="space-y-2.5">
      {messages.map((m, i) => (
        <li key={m.id} className="enter-up rounded-card bg-surface p-4 ring-1 ring-inset ring-line/70" style={{ ['--i' as string]: Math.min(i, 6) }}>
          <div className="flex items-start gap-3">
            <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', m.readAt ? 'bg-transparent' : 'bg-accent')} aria-label={m.readAt ? undefined : t('New')} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-base font-semibold text-ink">{m.title}</p>
                <span className="shrink-0 text-xs text-ink-3">{ago(m.createdAt)}</span>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-ink-2">{m.body}</p>
              {m.couponCode && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-field bg-accent-tint px-3 py-2 ring-1 ring-inset ring-accent-line">
                  <span className="font-mono text-sm font-semibold tracking-wide text-accent-ink">{m.couponCode}</span>
                  <Button size="sm" variant="accent" loading={using === m.couponCode} onClick={() => void redeem(m.couponCode!)}>
                    {t('Use coupon')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─── Favourites ──────────────────────────────────────────────────────────────

export function FavouritesScreen() {
  const { closeHub } = useHub();
  const member = useAuth((s) => Boolean(s.user?.member));
  const keys = useMyProfile()?.favourites;
  const menus = useLocal((s) => s.menus);
  const availability = useLocal((s) => s.availability);
  const vendors = useLocal((s) => s.vendors, jsonEqual);

  const maintenance = useLocal((s) => s.config.flags.maintenance);

  const groups = useMemo(() => {
    const byVendor = new Map<string, MenuItem[]>();
    for (const key of keys ?? []) {
      const [vendorId, itemId] = key.split(':') as [string, string];
      const item = menus[vendorId]?.categories.flatMap((c) => c.items).find((i) => i.id === itemId);
      if (!item) continue;
      byVendor.set(vendorId, [...(byVendor.get(vendorId) ?? []), item]);
    }
    return vendors.filter((v) => byVendor.has(v.id)).map((v) => ({ vendor: v, items: byVendor.get(v.id)! }));
  }, [keys, menus, vendors]);

  if (!member) return <SignInFirst text={t('Save the dishes you love and find them at every visit.')} />;
  if (groups.length === 0) {
    return (
      <Empty
        icon={Heart}
        title={t('No favourites yet')}
        text={t('Tap the heart next to any dish to keep it here.')}
        action={
          <Button variant="outline" onClick={closeHub}>
            {t('Browse the menu')}
          </Button>
        }
      />
    );
  }
  return (
    <>
      {groups.map(({ vendor, items }) => (
        <section key={vendor.id} className="mt-6 first:mt-0" aria-label={vendor.name}>
          <div className="flex items-baseline justify-between px-1 pb-2">
            <h3 className="text-base font-semibold text-ink">{vendor.name}</h3>
            {shopState(vendor, maintenance) !== 'open' && <span className="text-sm text-ink-3">{shopLine(vendor, maintenance)}</span>}
          </div>
          <ul className="grid gap-2.5">
            {items.map((item) => (
              <ItemRow key={item.id} item={item} vendorId={vendor.id} soldOut={Boolean(availability[vendor.id]?.unavailable?.[item.id])} state={shopState(vendor, maintenance)} {...toneOfItem(menus[vendor.id]?.categories, item.id)} />
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-4 px-1 text-sm text-ink-3">{t("Prices are today's menu prices.")}</p>
    </>
  );
}

// ─── Coupons ─────────────────────────────────────────────────────────────────

export function CouponsScreen() {
  const { push, closeHub } = useHub();
  const member = useAuth((s) => Boolean(s.user?.member));
  const [wallet, setWallet] = useState<WalletCoupon[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const scopeText = useScopeText();

  useEffect(() => {
    if (!member) return;
    walletCoupons()
      .then(setWallet)
      .catch(() => setWallet([]));
  }, [member]);

  const use = async (code: string) => {
    setPending(code);
    try {
      const reason = applyPreview(await previewCoupon(code));
      if (reason) return notifyError(t('{code} does not fit this cart yet.', { code }), { description: said(reason) });
      closeHub();
      useUi.getState().show('cart');
    } catch (err) {
      notifyError(t("Couldn't use that coupon"), { description: said((err as Error).message?.replace(/^Firebase: /, '') ?? '') });
    } finally {
      setPending(null);
    }
  };

  if (!member) return <SignInFirst text={t('Signed-in diners get coupons and offers as they launch.')} />;
  if (wallet === null) return <div className="shimmer h-28 rounded-card" aria-busy="true" />;
  if (wallet.length === 0) {
    return (
      <Empty
        icon={TicketPercent}
        title={t('No coupons yet')}
        text={t('Coupons you get will show up here. Turn on offers to hear about them first.')}
        action={
          <Button variant="outline" onClick={() => push({ name: 'notifications' })}>
            {t('Notification settings')}
          </Button>
        }
      />
    );
  }
  return (
    <>
      <ul className="space-y-2.5">
        {wallet.map((w) => (
          <li key={w.coupon.code}>
            <CouponTicket
              coupon={w.coupon}
              terms={couponTerms(w.coupon, scopeText)}
              reason={w.reason}
              action={
                w.usable && (
                  <Button size="sm" variant="accent" loading={pending === w.coupon.code} onClick={() => void use(w.coupon.code)}>
                    {t('Use now')}
                  </Button>
                )
              }
            />
          </li>
        ))}
      </ul>
      <p className="mt-4 px-1 text-sm text-ink-3">{t('Have a code from somewhere else? Enter it in your cart under “Apply a coupon”.')}</p>
    </>
  );
}

// ─── Payments and refunds ────────────────────────────────────────────────────

/* @translated */
const REFUND_LABEL: Record<string, { label: string; tone: 'ready' | 'prep' | 'danger' | 'muted' }> = {
  PENDING: { label: 'On its way', tone: 'prep' },
  PROCESSED: { label: 'Refunded', tone: 'ready' },
  FAILED: { label: 'Delayed', tone: 'danger' },
  NOT_REQUIRED: { label: 'Not charged', tone: 'muted' },
};

type RefundedTicket = SubOrder & { refund: NonNullable<SubOrder['refund']> };

export function PaymentsScreen() {
  const { push } = useHub();
  const uid = useAuth((s) => s.user?.uid);
  const orders = useMyOrders();
  const names = useVendorNames();
  const paidOnline = orders.filter((o) => isPaid(o) && o.payment.mode !== 'COUNTER');
  const refundedKey = orders
    .filter((o) => o.status === 'PARTIALLY_REFUNDED' || o.status === 'REFUNDED' || o.status === 'CANCELLED')
    .slice(0, 10)
    .map((o) => o.id)
    .join(',');
  const refunds = useLocal((s) => {
    const ids = new Set(refundedKey.split(','));
    return Object.values(s.subOrders).filter((x): x is RefundedTicket => Boolean(x.refund) && ids.has(x.orderId));
  }, jsonEqual);

  // Refund details live on each shop's ticket; load them for the most recent refunded orders.
  useEffect(() => {
    if (!uid || !refundedKey) return;
    void live()
      .then((l) => Promise.all(refundedKey.split(',').map((id) => l.fetchTickets(uid, id))))
      .catch(() => undefined);
  }, [uid, refundedKey]);

  return (
    <>
      <div className="flex gap-3 rounded-card bg-ready-tint p-4 ring-1 ring-inset ring-ready/20">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ready" strokeWidth={1.75} />
        <div className="text-sm text-ink-2">
          <p className="font-semibold text-ink">{t('Your card and UPI details never reach Qrave')}</p>
          <p className="mt-1">
            {t('Payments run on Razorpay, an RBI-authorised payment gateway. Saved cards and UPI IDs stay with Razorpay and your UPI app, and you pick them in the payment window each time.')}
          </p>
        </div>
      </div>

      {refunds.length > 0 && (
        <>
          <Group title={t('Refunds')} className="mt-6">
            {refunds.map((x) => {
              const label = REFUND_LABEL[x.refund.status] ?? REFUND_LABEL.PENDING!;
              return (
                <button key={x.id} type="button" onClick={() => push({ name: 'order', id: x.orderId })} className="hover-surface flex w-full items-center gap-3 px-4 py-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium tabular-nums text-ink">{formatPaise(x.refund.amountPaise)}</span>
                    <span className="block truncate text-sm text-ink-3">
                      {x.vendorName} · {shortOrderNo(x.orderId)}
                    </span>
                  </span>
                  <Pill tone={label.tone}>{t(label.label)}</Pill>
                </button>
              );
            })}
          </Group>
          <p className="mt-2 px-1 text-sm text-ink-3">{t('Banks usually take 5 to 7 working days to show a refund.')}</p>
        </>
      )}

      <Group title={t('Payments')} className="mt-6">
        {paidOnline.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-3">{t('Online payments you make show up here.')}</p>
        ) : (
          paidOnline.map((o) => (
            <button key={o.id} type="button" onClick={() => push({ name: 'order', id: o.id })} className="hover-surface flex w-full items-center gap-3 px-4 py-3 text-left">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2">
                <Wallet className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-medium text-ink">{[...new Set(o.items.map((i) => names[i.vendorId] ?? t('A shop')))].join(' · ')}</span>
                <span className="block text-sm text-ink-3">
                  {dayFormat.format(o.createdAt)}, {timeFormat.format(o.createdAt)}
                  {o.payment.method ? ` · ${o.payment.method}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-base font-semibold tabular-nums text-ink">{formatPaise(o.totals.totalPaise)}</span>
            </button>
          ))
        )}
      </Group>
    </>
  );
}

// ─── Points ──────────────────────────────────────────────────────────────────

export function PointsScreen() {
  const profile = useMyProfile();
  const perRupee = useLocal((s) => s.config.pointsPerRupee);
  const everyRupees = perRupee > 0 ? Math.round(1 / perRupee) : 10;
  return (
    <>
      <div className="rounded-card bg-accent-tint p-5 ring-1 ring-inset ring-accent-line">
        <p className="text-sm font-medium text-accent-ink">{t('Qrave points')}</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink">{profile?.pointsBalance ?? 0}</p>
        <p className="mt-1 text-sm text-ink-2">{t('1 point for every ₹{n} you spend, added when you collect your food.', { n: everyRupees })}</p>
      </div>
      <p className="mt-4 px-1 text-sm text-ink-3">{t('Ways to use your points are coming. Your balance is kept safe until then.')}</p>
    </>
  );
}

// ─── Notifications ───────────────────────────────────────────────────────────

export function NotificationsScreen() {
  const member = useAuth((s) => Boolean(s.user?.member));
  const prefs = useMyProfile()?.prefs ?? {};
  const [saving, setSaving] = useState<string | null>(null);

  const set = async (key: 'orderUpdates' | 'offers', on: boolean) => {
    setSaving(key);
    try {
      await accountCall({ action: 'SET_PREFS', [key]: on });
    } catch (err) {
      notifyError(t("Couldn't save that"), { description: said((err as Error).message) || t('Try again.') });
    } finally {
      setSaving(null);
    }
  };

  if (!member) {
    return (
      <>
        <ThisPhone />
        <div className="mt-6">
          <SignInFirst text={t('Sign in to choose what else we tell you about, like offers as they launch.')} />
        </div>
      </>
    );
  }
  return (
    <>
      <ThisPhone />
      <Group title={t('What to tell you')} className="mt-6">
        <Switch
          label={t('Order updates')}
          description={t("When a shop accepts your order and when it's ready.")}
          checked={prefs.orderUpdates !== false}
          disabled={saving === 'orderUpdates'}
          onChange={(on) => void set('orderUpdates', on)}
        />
        <Switch
          label={t('Offers and announcements')}
          description={t('New coupons, offers and court news. Only a few a month.')}
          checked={prefs.offers === true}
          disabled={saving === 'offers'}
          onChange={(on) => void set('offers', on)}
        />
      </Group>
      <p className="mt-3 flex items-start gap-2 px-1 text-sm text-ink-3">
        <BellRing className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
        {t('You can change these any time. We never share your details with the shops or anyone else.')}
      </p>
    </>
  );
}

/* @translated */
const PHONE_STATE: Record<PushState, { title: string; text: string }> = {
  on: { title: 'On for this phone', text: 'You get alerts even when the app is closed.' },
  off: { title: 'Off for this phone', text: 'Turn on to get a buzz when your food is ready.' },
  blocked: { title: 'Blocked in your browser', text: 'Allow notifications for this site in your browser settings, then come back.' },
  install: { title: 'iPhone needs one step', text: 'Tap Share, then Add to Home Screen. Open Qrave from there to turn on alerts.' },
  unsupported: { title: 'Not available in this browser', text: 'Try Chrome on Android, or a laptop browser. Your order screen still buzzes while it is open.' },
  unavailable: { title: 'Coming soon', text: 'Phone alerts are being set up. Messages still arrive in your inbox.' },
};

function ThisPhone() {
  const state = usePushState();
  const [pending, setPending] = useState(false);
  const copy = PHONE_STATE[state];

  const toggle = async () => {
    setPending(true);
    try {
      if (state === 'on') await disablePush();
      else {
        const next = await enablePush();
        if (next === 'blocked') notifyError(t('Notifications are blocked'), { description: t('Allow them for this site in your browser settings.') });
      }
    } catch (err) {
      console.error('Push setup failed', err);
      notifyError(t("Couldn't change notifications"), { description: t('Try again in a moment.') });
    } finally {
      setPending(false);
    }
  };

  return (
    <Group title={t('This phone')}>
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full', state === 'on' ? 'bg-ready-tint text-ready' : 'bg-surface-2 text-ink-2')}>
          <BellRing className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium text-ink">{t(copy.title)}</p>
          <p className="text-sm text-ink-3">{t(copy.text)}</p>
        </div>
        {(state === 'on' || state === 'off') && (
          <Button size="sm" variant={state === 'on' ? 'ghost' : 'tint'} loading={pending} onClick={() => void toggle()}>
            {state === 'on' ? t('Turn off') : t('Turn on')}
          </Button>
        )}
      </div>
    </Group>
  );
}

// ─── Profile ─────────────────────────────────────────────────────────────────

export function ProfileScreen() {
  const { session, back } = useHub();
  const user = useAuth((s) => s.user);
  const profile = useMyProfile();
  const [name, setName] = useState(profile?.name ?? user?.name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [studentId, setStudentId] = useState(profile?.studentId ?? '');
  const [vegOnly, setVegOnly] = useState(useVeg.getState().on);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const ids = { name: useId(), phone: useId(), student: useId() };

  if (!user?.member) return <SignInFirst text={t('Set the name on your food tokens, your mobile number and your preferences.')} />;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError(t('Enter at least 2 letters for your name.'));
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return setError(t('Enter a 10-digit mobile number, or leave it empty.'));
    setError(null);
    setPending(true);
    try {
      const { profile: saved } = await accountCall<{ profile: AccountProfile }>({ action: 'UPDATE_PROFILE', ...(session ? { sessionId: session.id } : {}), name: name.trim(), phone, studentId: studentId.trim() });
      useVeg.getState().set(vegOnly);
      if (vegOnly !== (profile?.prefs?.vegOnly === true)) await accountCall({ action: 'SET_PREFS', vegOnly });
      rememberDetails(saved);
      renameSession(saved.name);
      notify(t('Profile saved'));
      back();
    } catch (err) {
      setError(said((err as Error).message) || t("Couldn't save. Try again."));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="space-y-5">
      <div className="space-y-2">
        <label htmlFor={ids.name} className="block text-sm font-medium text-ink">
          {t('Name on your food tokens')}
        </label>
        <input id={ids.name} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name" className={fieldClass} />
      </div>
      <div className="space-y-2">
        <label htmlFor={ids.phone} className="block text-sm font-medium text-ink">
          {t('Mobile number')}
        </label>
        <div className="flex h-12 items-center rounded-field bg-surface-2 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/50">
          <span className="pl-3.5 pr-2 text-md font-medium text-ink-3" aria-hidden>
            +91
          </span>
          <input
            id={ids.phone}
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
            autoComplete="tel-national"
            placeholder="98765 43210"
            className="h-full min-w-0 flex-1 bg-transparent pr-3.5 text-md tabular-nums text-ink outline-none placeholder:text-ink-3"
          />
        </div>
        <p className="text-sm text-ink-3">{t("For payment receipts. We don't call or text you.")}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={ids.student} className="block text-sm font-medium text-ink">
          {t('REVA student or staff ID')}{' '}<span className="font-normal text-ink-3">{t('(optional)')}</span>
        </label>
        <input id={ids.student} value={studentId} maxLength={20} onChange={(e) => setStudentId(e.target.value.toUpperCase())} placeholder={t('R20EA123')} className={cx(fieldClass, 'uppercase')} />
      </div>
      <div className="space-y-2">
        <span className="block text-sm font-medium text-ink">{t('Account email')}</span>
        <input value={user.email ?? ''} disabled className={fieldClass} aria-label={t('Account email')} />
      </div>
      <Group>
        <Switch label={t('Veg only menu')} description={t('Open the menu with only vegetarian dishes showing.')} checked={vegOnly} onChange={setVegOnly} />
      </Group>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" block loading={pending}>
        {t('Save')}
      </Button>
    </form>
  );
}

// ─── Help ────────────────────────────────────────────────────────────────────

/* @translated */
const FAQ = [
  {
    q: 'I paid but my order is not showing',
    a: 'Wait a minute with the order open while the payment is confirmed. If it fails or comes too late, any money taken goes back to you by itself, the same way you paid.',
  },
  {
    q: 'When will I get my refund?',
    a: 'If a shop can’t make your food, the refund starts straight away. Banks take 5 to 7 working days to show it. You can follow it in Payments and refunds.',
  },
  {
    q: 'How do tokens work?',
    a: 'Each shop gives you its own token, like RM-042. When your food is ready the token turns green and your phone buzzes. Say your pickup code at that shop’s counter.',
  },
  {
    q: 'Can I change or cancel an order?',
    a: 'Not in the app. Ask at the shop counter before they start cooking. If the shop cancels it, all your money for that shop’s food goes back.',
  },
  {
    q: 'Something was wrong or missing',
    a: 'Open the order and tap “Report a problem” under that shop. The shop and the Qrave team both see it, and the reply comes on the order.',
  },
];

export function HelpScreen() {
  const { push } = useHub();
  return (
    <>
      <div className="divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-inset ring-line/70">
        {FAQ.map((f) => (
          <details key={f.q} className="group">
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-medium text-ink [&::-webkit-details-marker]:hidden">
              {t(f.q)}
              <span aria-hidden className="text-lg text-ink-3 transition-transform duration-200 group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="px-4 pb-4 text-sm text-ink-2">{t(f.a)}</p>
          </details>
        ))}
      </div>
      <div className="mt-6 rounded-card bg-surface p-4 ring-1 ring-inset ring-line/70">
        <p className="text-base font-semibold text-ink">{t('Still stuck?')}</p>
        <p className="mt-1 text-sm text-ink-2">{t('Ask at the shop counter, or open the order and report the problem. Shops and the Qrave team see it right away.')}</p>
        <Button variant="outline" className="mt-3" onClick={() => push({ name: 'orders' })}>
          {t('Go to your orders')}
        </Button>
      </div>
    </>
  );
}

// ─── Privacy and account ─────────────────────────────────────────────────────

export function PrivacyScreen() {
  const user = useAuth((s) => s.user);
  const [confirming, setConfirming] = useState(false);

  const [busy, setBusy] = useState(false);
  // The server gathers it: everything held on the account, not only what happens to be loaded on this phone.
  const download = async () => {
    setBusy(true);
    try {
      const data = await accountCall<Record<string, unknown>>({ action: 'MY_DATA' });
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'qrave-my-data.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(t('Your data is downloaded'), { description: t('Look for qrave-my-data.json in your downloads.') });
    } catch (err) {
      notifyError(t("Couldn't get your data"), { description: said((err as Error).message) || t('Try again.') });
    } finally {
      setBusy(false);
    }
  };

  if (!user?.member) return <SignInFirst text={t('Download or delete what we keep about your account.')} />;
  return (
    <>
      <div className="rounded-card bg-surface p-4 text-sm text-ink-2 ring-1 ring-inset ring-line/70">
        <p className="text-base font-semibold text-ink">{t('What we keep')}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{t('Your name and email, and your Google photo if you signed in with Google.')}</li>
          <li>{t('The mobile number and student ID you add.')}</li>
          <li>{t('Your orders, favourites and preferences.')}</li>
        </ul>
        <p className="mt-3">{t('Shops see only the name on your token. We never sell your data.')}</p>
      </div>
      <Group className="mt-6">
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => void download()} className="hover-surface flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left">
          <Download className="h-[18px] w-[18px] text-ink-2" strokeWidth={1.75} />
          <span className="text-base font-medium text-ink">{t('Download my data')}</span>
        </button>
        <button type="button" onClick={() => setConfirming(true)} className="hover-surface flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left">
          <Trash2 className="h-[18px] w-[18px] text-danger" strokeWidth={1.75} />
          <span className="text-base font-medium text-danger">{t('Delete my account')}</span>
        </button>
      </Group>
      <DeleteAccountSheet open={confirming} onClose={() => setConfirming(false)} />
    </>
  );
}

function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState(false);
  const inputId = useId();
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const remove = async () => {
    setPending(true);
    try {
      await accountCall({ action: 'DELETE_ACCOUNT', confirm: 'DELETE' });
      notify(t('Your account is deleted'));
      await signOutToGuest();
    } catch (err) {
      setPending(false);
      notifyError(t("Couldn't delete your account"), { description: said((err as Error).message) || t('Try again.') });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Delete your account?')}
      description={t("Your profile, favourites and saved details are removed. This can't be undone.")}
      footer={
        <div className="space-y-1">
          <Button size="lg" block disabled={typed !== 'DELETE'} loading={pending} onClick={() => void remove()} className="!bg-danger !text-white disabled:!bg-danger/40">
            {t('Delete for good')}
          </Button>
          <Button variant="ghost" block onClick={onClose}>
            {t('Keep my account')}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-ink-2">{t('The court keeps its record of past orders for its accounts, without your name, email or number.')}</p>
      <label htmlFor={inputId} className="mt-4 block text-sm font-medium text-ink">
        {t('Type DELETE to confirm')}
      </label>
      <input id={inputId} value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} autoCapitalize="characters" className={cx(fieldClass, 'mt-2 uppercase')} />
    </Sheet>
  );
}
