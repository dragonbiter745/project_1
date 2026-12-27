import { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { acceptDeadline, formatPaise, readyBy, type Order, type SubOrder, type Vendor } from '@foodcourt/shared';
import { cx, prefersReducedMotion } from '../../lib/format';
import { ComplaintNote } from './ComplaintNote';
import { perDishFee } from '../../lib/dishFee';
import { count, t } from '../../lib/i18n';
import { clockTime, shopState } from '../../lib/shop';
import { jsonEqual, useLocal } from '../../lib/store';
import { SignInNudge } from '../auth/SignInNudge';
import { PushPrompt } from '../notifications/PushPrompt';
import { usePushState } from '../notifications/push';
import { useCart } from '../cart/cartStore';
import { useNav } from '../nav/navStore';
import { useProfile } from '../auth/profileStore';
import type { PickupSession } from '../session/session';
import { useUi } from '../ui/uiStore';
import { ReportProblemSheet, type ReportTarget } from './ReportProblemSheet';
import { shareToken } from './shareToken';
import { TokenSpotlight, type Spotlight } from './TokenSpotlight';
import { isClosedWithRefund, tokenNumber, useActiveOrder } from './useActiveOrder';
import { lateRefundText, ticketRefundText } from './refundText';
import { Button, Sheet, useNow, useWakeLock } from '@foodcourt/ui';

const MINUTE = 60_000;

export function TrackingSheet({ session }: { session: PickupSession | null }) {
  const open = useUi((s) => s.open.tracking);
  const hide = useUi((s) => s.hide);
  // Back from paying on the website, the pickup session may still be loading.
  const profileName = useProfile((s) => s.profile?.name);
  const displayName = session?.displayName ?? profileName ?? '';
  const setActiveOrder = useCart((s) => s.setActiveOrder);
  const others = useCart((s) => s.openOrderIds);
  const { orderId, order, subOrders } = useActiveOrder();
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const now = useNow(20_000, open);

  const finished = subOrders.length > 0 && subOrders.every((s) => s.status === 'COLLECTED' || isClosedWithRefund(s.status));
  const multi = subOrders.length > 1;
  const next = others.find((id) => id !== orderId) ?? null;

  useWakeLock(open && Boolean(orderId) && !finished);

  const close = () => hide('tracking');
  const title = subOrders.length === 1 ? t('Token {token}', { token: subOrders[0]!.token }) : orderId ? t('Your order {no}', { no: `#${orderId.slice(-4).toUpperCase()}` }) : t('Your order');

  return (
    <>
      <Sheet
        dark
        open={open && Boolean(orderId)}
        onClose={close}
        title={title}
        description={displayName ? `${t('Pickup at the counter')} · ${displayName}` : t('Pickup at the counter')}
        footer={
          finished ? (
            <Button
              size="lg"
              block
              onClick={() => {
                // Another order may still be on its way: move on to it instead of losing sight of it.
                setActiveOrder(next);
                if (!next) close();
              }}
            >
              {next ? t('See my other order') : t('Done')}
            </Button>
          ) : (
            <button type="button" onClick={close} className="pressable mb-1 min-h-[52px] w-full rounded-[16px] border border-white/25 text-[0.9375rem] font-bold text-white">
              {t('Back to the menu')}
            </button>
          )
        }
      >
        {subOrders.length === 0 ? (
          <PaymentPending order={order} now={now} />
        ) : (
          <div className="space-y-6">
            {multi && order && <Tokens subs={subOrders} paidPaise={order.totals.totalPaise} />}
            {next && !finished && (
              <button type="button" onClick={() => setActiveOrder(next)} className="pressable min-h-11 w-full rounded-[14px] bg-white/10 px-4 text-[0.9062rem] font-bold text-white">
                {t('You have another order too. See it')}
              </button>
            )}
            {subOrders.map((sub) => (
              <SubOrderCard
                key={sub.id}
                sub={sub}
                displayName={displayName}
                order={order}
                multi={multi}
                fee={perDishFee(order)}
                vendor={vendors.find((v) => v.id === sub.vendorId)}
                othersOpen={vendors.some((v) => v.id !== sub.vendorId && shopState(v) === 'open')}
                now={now}
                onShowToken={() => setSpotlight({ token: sub.token, pickupCode: sub.pickupCode, vendorName: sub.vendorName, displayName, ready: sub.status === 'READY' })}
                onReport={() => setReport({ orderId: sub.orderId, subOrderId: sub.id, vendorId: sub.vendorId, vendorName: sub.vendorName })}
              />
            ))}
            {!finished && <PushPrompt />}
            {finished && <SignInNudge place="tracking" />}
          </div>
        )}
      </Sheet>
      <ReportProblemSheet target={report} onClose={() => setReport(null)} />
      <TokenSpotlight spot={spotlight} onClose={() => setSpotlight(null)} />
    </>
  );
}

function PaymentPending({ order, now }: { order: Order | null; now: number }) {
  const box = 'rounded-[20px] bg-white/10 px-5 py-8 text-center';
  if (order?.lateRefund) {
    return (
      <div className={box} role="status">
        <p className="text-lg font-bold text-white">{t('Your payment came too late')}</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-white/85">{lateRefundText(order.lateRefund)}</p>
      </div>
    );
  }
  if (order?.status === 'FAILED' || order?.status === 'EXPIRED') {
    return (
      <div className={box} role="alert">
        <p className="text-lg font-bold text-white">{t("Payment didn't go through")}</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-white/85">{t('No shop is making this order. If your bank took any money, it goes back to you by itself in 5 to 7 working days.')}</p>
      </div>
    );
  }
  // A payment normally confirms in seconds. After a minute say plainly that nothing has arrived, and what to do.
  if (order && now - order.createdAt > MINUTE) {
    return (
      <div className={box} role="status">
        <p className="text-lg font-bold text-white">{t('Not paid yet')}</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-white/85">{t('We have not got your payment, so no shop has started. If you did pay, this page changes by itself, or the money goes back to you.')}</p>
        <button
          type="button"
          onClick={() => {
            useUi.getState().hide('tracking');
            window.setTimeout(() => useUi.getState().show('cart'), 400);
          }}
          className="pressable mt-5 min-h-12 rounded-[14px] bg-accent px-6 text-[0.9375rem] font-extrabold text-ink"
        >
          {t("I didn't pay. Open my cart")}
        </button>
      </div>
    );
  }
  return (
    <div className={cx(box, 'flex flex-col items-center')} role="status">
      <span className="spinner block h-8 w-8 rounded-full border-[3px] border-accent border-r-transparent" aria-hidden />
      <p className="mt-5 text-lg font-bold text-white">{t('Checking your payment')}</p>
      <p className="mt-2 text-[0.9375rem] text-white/85">{t('This takes a few seconds. Keep this page open.')}</p>
    </div>
  );
}

const shortState = (s: SubOrder): string =>
  s.status === 'READY' ? t('Ready') : s.status === 'COLLECTED' ? t('Collected') : isClosedWithRefund(s.status) ? t('Not coming') : s.status === 'NEW' ? t('Waiting for the shop') : t('Cooking');

/** Two shops, two tokens: both on the first screen, with where each one stands. */
function Tokens({ subs, paidPaise }: { subs: SubOrder[]; paidPaise: number }) {
  return (
    <section aria-label={t('Your tokens')} className="rounded-[22px] bg-white/10 p-4">
      <p className="text-[0.875rem] font-bold text-white">
        {t('{n} shops, {n} tokens.', { n: subs.length })} {t('Paid {amount}', { amount: formatPaise(paidPaise) })}
      </p>
      <ul className="mt-3 space-y-2">
        {subs.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => document.getElementById(`ticket-${s.id}`)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })} className={cx('pressable flex min-h-14 w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left', s.status === 'READY' ? 'bg-[#E3F6EA] text-ink' : 'bg-white/10 text-white')}>
              <b className="shrink-0 font-mono text-[1.125rem]">{s.token}</b>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9375rem] font-bold leading-tight">{s.vendorName}</span>
                <span className="block text-[0.8438rem]">{shortState(s)}</span>
              </span>
              {s.status === 'READY' && <Check className="h-5 w-5 shrink-0 text-ready" strokeWidth={3} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const why = (reason?: string | null): string => (reason ? ` ${t('Reason')}: ${reason.replace(/\.$/, '')}.` : '');

function statusMessage(sub: SubOrder, displayName: string, vendor: Vendor | undefined, late: boolean): string {
  const shop = sub.vendorName ?? t('The shop');
  switch (sub.status) {
    case 'NEW': {
      const by = clockTime(acceptDeadline(sub, vendor?.acceptSlaSec));
      if (sub.slowNoticeAt) return t('{shop} has not answered yet. If nobody answers by {time}, all your money for this part goes back to you.', { shop, time: by });
      if (sub.reopenedAt) return t('{shop} is looking at your order again.', { shop });
      return t('{shop} has to say yes first. It has until {time}.', { shop, time: by });
    }
    case 'ACCEPTED':
    case 'PREPARING':
      if (late) return t('{shop} is running late. Your food is still coming. You can ask at the counter.', { shop });
      return t('{shop} is cooking your food.', { shop });
    case 'READY':
      return displayName ? t('{name}, your {shop} food is ready at the counter.', { name: displayName, shop }) : t('Your {shop} food is ready at the counter.', { shop });
    case 'COLLECTED':
      if (sub.refund) return `${t('{shop} gave you a refund.', { shop })} ${ticketRefundText(sub)}`;
      if (sub.notCollected) return t('Nobody came for this food, so {shop} closed the order. If you are still here, go to the counter with your token.', { shop });
      return t('Collected. Enjoy your meal.');
    case 'REJECTED':
      return `${t("{shop} couldn't take this order.", { shop })}${why(sub.rejectReason)} ${ticketRefundText(sub)}`;
    case 'TIMED_OUT':
      return `${t("{shop} didn't answer in time.", { shop })} ${ticketRefundText(sub)}`;
    case 'CANCELLED':
      return `${t('{shop} cancelled this order.', { shop })}${why(sub.cancelReason)} ${ticketRefundText(sub)}`;
    default:
      return '';
  }
}

interface SubOrderCardProps {
  sub: SubOrder;
  displayName: string;
  order: Order | null | undefined;
  multi: boolean;
  /** What each dish carried in Qrave's fee on this order. */
  fee: number;
  vendor: Vendor | undefined;
  /** Another shop could cook instead when this one says no. */
  othersOpen: boolean;
  now: number;
  onShowToken: () => void;
  onReport: () => void;
}

/* @translated */
const NODES = ['Paid', 'Accepted', 'Cooking', 'Ready'] as const;

/** One shop's part of the order: the token first, then where it stands, then what was ordered. */
function SubOrderCard({ sub, order, displayName, multi, fee, vendor, othersOpen, now, onShowToken, onReport }: SubOrderCardProps) {
  // Only promise an alert with the app closed when this phone has actually switched alerts on.
  const alertsOn = usePushState() === 'on';
  const ready = sub.status === 'READY';
  const done = sub.status === 'COLLECTED';
  const closed = isClosedWithRefund(sub.status);
  const cooking = sub.status === 'ACCEPTED' || sub.status === 'PREPARING';
  const cardRef = useRef<HTMLElement>(null);
  const previousStatus = useRef(sub.status);
  // How many steps are finished. "Accepted" fills only once the shop has really said yes.
  const reachedTo = sub.status === 'NEW' ? 0 : cooking ? 1 : 3;
  const eta = readyBy(sub, vendor?.defaultPrepMin);
  const late = cooking && now > eta;
  const remaining = Math.max(1, Math.ceil((eta - now) / MINUTE));
  const dishes = sub.items.reduce((n, i) => n + i.qty, 0);
  const paid = sub.subtotalPaise + fee * dishes;
  const shop = sub.vendorName ?? t('The shop');
  const headline = ready ? t('Ready to collect') : done ? (sub.notCollected ? t('Not collected') : t('Collected')) : closed ? t('Not coming') : sub.status === 'NEW' ? t('Waiting for the shop') : late ? t('Running late') : t('Cooking now');

  // One small pop the moment this shop's food turns ready; not on first render.
  useEffect(() => {
    if (sub.status === 'READY' && previousStatus.current !== 'READY' && !prefersReducedMotion()) {
      cardRef.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    previousStatus.current = sub.status;
  }, [sub.status]);

  return (
    <article ref={cardRef} id={`ticket-${sub.id}`} className="scroll-mt-4 space-y-3 text-center" aria-labelledby={`ticket-${sub.id}-h`}>
      <h3 id={`ticket-${sub.id}-h`} className="text-[1.25rem] font-extrabold leading-tight text-white">
        {shop}
        <span className="sr-only">. {t('Token {token}', { token: sub.token })}</span>
      </h3>

      {!closed && !done && (
        <div className={cx('rounded-[24px] px-4 pb-4 pt-5', ready ? 'bg-[#1E7A46]' : 'bg-white/10')}>
          <p className="text-[0.875rem] font-bold text-white" aria-hidden>
            {t('Your token')}
          </p>
          <p className={cx('font-display font-extrabold leading-[0.95] tracking-tight', multi ? 'text-[5.5rem]' : 'text-[8rem]', ready ? 'text-white' : 'text-accent')} aria-hidden>
            {tokenNumber(sub.token)}
          </p>
          <p className="font-mono text-[0.9375rem] font-bold tracking-wider text-white/85" aria-hidden>
            {sub.token}
          </p>
          {sub.pickupCode && (
            <div className="mx-auto mt-3 w-fit rounded-[18px] bg-white px-6 py-3 text-ink">
              <p className="text-[0.8125rem] font-bold text-ink-2">{t('Pickup code')}</p>
              <p className="font-mono text-[2.75rem] font-extrabold leading-none tracking-[0.12em]">
                <span aria-hidden>{sub.pickupCode}</span>
                <span className="sr-only">{sub.pickupCode.split('').join(' ')}</span>
              </p>
              <p className="mt-1.5 text-[0.8438rem] text-ink-2">{t('Say this code at the counter to get your food')}</p>
            </div>
          )}
          {vendor?.counterNote && (
            <p className="mt-3 text-[0.9375rem] font-semibold text-white">
              {t('Where')}: {vendor.counterNote}
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={onShowToken} aria-label={t('Show token {token} full screen', { token: sub.token })} className="pressable min-h-12 rounded-[14px] bg-white px-3 text-[0.9062rem] font-bold text-ink">
              {t('Show it big')}
            </button>
            <button type="button" onClick={() => void shareToken(sub, vendor?.counterNote ?? undefined)} aria-label={t('Share token {token} with a friend', { token: sub.token })} className="pressable flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-white/15 px-3 text-[0.9062rem] font-bold text-white">
              <Share2 className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden /> {t('Share with a friend')}
            </button>
          </div>
        </div>
      )}

      <div className={cx('rounded-[22px] p-5 text-left', ready ? 'bg-[#E3F6EA]' : closed || late ? 'bg-danger-tint' : 'bg-[#FFF6EE]')}>
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p role="status" className="font-display text-[1.625rem] font-extrabold leading-tight text-ink">
            <span className="sr-only">{shop}: </span>
            {headline}
          </p>
          {cooking && (
            <p className="text-right text-ink">
              {!late && <span className="block font-display text-[1.625rem] font-extrabold leading-tight">{t('about {n} min', { n: remaining })}</span>}
              <span className="block text-[0.8438rem] text-ink-2">{late ? t('was due by {time}', { time: clockTime(eta) }) : t('ready by {time}', { time: clockTime(eta) })}</span>
            </p>
          )}
        </div>
        {!closed && (
          <ol className="mt-4 flex items-start" aria-label={t('Order steps')}>
            {NODES.map((label, i) => {
              const reached = i <= reachedTo;
              const isNow = !done && !ready && i === reachedTo + 1;
              return (
                <li key={label} className="relative flex flex-1 flex-col items-center" aria-current={isNow ? 'step' : undefined}>
                  {i > 0 && <span className={cx('absolute left-[-50%] right-[50%] top-[17px] h-1', reached ? 'bg-ready' : 'bg-line-strong')} aria-hidden />}
                  <span className={cx('relative z-10 grid h-9 w-9 place-items-center rounded-full', reached ? 'bg-ready text-white' : isNow ? 'bg-white ring-[3px] ring-accent' : 'bg-line-strong')}>
                    {reached && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
                    {isNow && <span className="live-dot h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />}
                  </span>
                  <span className={cx('mt-2 text-[0.8125rem]', isNow ? 'font-extrabold text-ink' : 'font-semibold text-ink-2')}>
                    {t(label)}
                    <span className="sr-only">{reached ? `, ${t('done')}` : ''}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-4 text-[0.9375rem] leading-snug text-ink">
          {statusMessage(sub, displayName, vendor, late)}
          {cooking && sub.extraMin ? ` ${t('The kitchen asked for {n} more minutes.', { n: sub.extraMin })}` : ''}
          {(cooking || sub.status === 'NEW') && ` ${alertsOn ? t('Your phone gets an alert when it is ready.') : t('Keep Qrave open: it buzzes when your food is ready.')}`}
        </p>
        {(closed || sub.slowNoticeAt) && !done && othersOpen && (
          <button
            type="button"
            onClick={() => {
              useUi.getState().hide('tracking');
              window.setTimeout(() => useNav.getState().go({ name: 'home' }), 400);
            }}
            className="pressable mt-4 min-h-12 w-full rounded-[14px] bg-ink px-4 text-[0.9375rem] font-bold text-white"
          >
            {t('See shops open now')}
          </button>
        )}
      </div>

      <div className="rounded-[22px] bg-surface p-5 text-left">
        <h4 className="text-[1.0625rem] font-extrabold text-ink">
          {count(dishes, 'item', 'items')} · {t('Paid {amount}', { amount: formatPaise(paid) })}
        </h4>
        <p className="text-[0.8438rem] text-ink-3">{t('Ordered at {time}', { time: clockTime(sub.ts.placed) })}</p>
        <ul className="mt-2.5 space-y-1.5 text-[0.9375rem] text-ink">
          {sub.items.map((item, i) => (
            <li key={`${item.id}-${i}`} className="flex justify-between gap-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {item.qty} × {item.name}
                {item.note && <span className="block text-[0.875rem] text-ink-2">{t('Your note')}: {item.note}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{formatPaise(item.pricePaise * item.qty)}</span>
            </li>
          ))}
          {fee > 0 && (
            <li className="flex justify-between gap-3 text-ink-3">
              <span>
                {t('Qrave fee')} · {formatPaise(fee)} × {dishes}
              </span>
              <span className="shrink-0 tabular-nums">{formatPaise(fee * dishes)}</span>
            </li>
          )}
        </ul>
        <ComplaintNote order={order} ticketId={sub.id} />
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              useUi.getState().hide('tracking');
              useUi.getState().showReceipt(sub.orderId);
            }}
            className="pressable min-h-12 rounded-[14px] border border-line-strong px-2 text-[0.9062rem] font-bold text-ink"
          >
            {t('Receipt')}
          </button>
          <button type="button" onClick={onReport} className="pressable min-h-12 rounded-[14px] border border-line-strong px-2 text-[0.9062rem] font-bold text-ink">
            {t('Report a problem')}
          </button>
        </div>
      </div>
    </article>
  );
}
