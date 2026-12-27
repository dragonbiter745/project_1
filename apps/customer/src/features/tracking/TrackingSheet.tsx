import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { formatPaise, type Order, type SubOrder } from '@foodcourt/shared';
import { cx, prefersReducedMotion } from '../../lib/format';
import { ComplaintNote } from './ComplaintNote';
import { perDishFee } from '../../lib/dishFee';
import { jsonEqual, useLocal } from '../../lib/store';
import { SignInNudge } from '../auth/SignInNudge';
import { PushPrompt } from '../notifications/PushPrompt';
import { usePushState } from '../notifications/push';
import { useCart } from '../cart/cartStore';
import { useProfile } from '../auth/profileStore';
import { placeLabel, type TableSession } from '../session/useTableSession';
import { useUi } from '../ui/uiStore';
import { ReportProblemSheet, type ReportTarget } from './ReportProblemSheet';
import { TokenSpotlight, type Spotlight } from './TokenSpotlight';
import { isClosedWithRefund, stepIndex, useActiveOrder } from './useActiveOrder';
import { Button, Sheet, useNow, useWakeLock } from '@foodcourt/ui';

const MINUTE = 60_000;

export function TrackingSheet({ session }: { session: TableSession | null }) {
  const open = useUi((s) => s.open.tracking);
  const hide = useUi((s) => s.hide);
  // Back from paying on the website, the pickup session may still be loading.
  const profileName = useProfile((s) => s.profile?.name);
  const displayName = session?.displayName ?? profileName ?? 'You';
  const setActiveOrder = useCart((s) => s.setActiveOrder);
  const { orderId, order, subOrders } = useActiveOrder();
  const prepMinutes = useLocal(
    (s) => Object.fromEntries(s.vendors.map((v) => [v.id, v.defaultPrepMin])) as Record<string, number>,
    jsonEqual
  );
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const now = useNow(30_000, open);

  const finished =
    subOrders.length > 0 && subOrders.every((s) => s.status === 'COLLECTED' || isClosedWithRefund(s.status));

  useWakeLock(Boolean(orderId) && !finished);

  const close = () => hide('tracking');

  return (
    <>
      <Sheet
        dark
        open={open && Boolean(orderId)}
        onClose={close}
        title={orderId ? `Order #${orderId.slice(-4).toUpperCase()}` : 'Your order'}
        description={`${placeLabel(session)} · ${displayName}`}
        footer={
          finished ? (
            <Button
              size="lg"
              block
              onClick={() => {
                // Another order may still be on its way: move on to it instead of losing sight of it.
                const next = useCart.getState().openOrderIds.find((id) => id !== orderId) ?? null;
                setActiveOrder(next);
                if (!next) close();
              }}
            >
              Done
            </Button>
          ) : (
            <button type="button" onClick={close} className="pressable mb-1 h-[52px] w-full rounded-[16px] border border-white/25 text-[15px] font-bold text-white">
              Add something while you wait
            </button>
          )
        }
      >
        {subOrders.length === 0 ? (
          <PaymentPending order={order} now={now} />
        ) : (
          <div className="space-y-3">
            {subOrders.map((sub) => (
              <SubOrderCard
                key={sub.id}
                sub={sub}
                displayName={displayName}
                order={order}
                fee={perDishFee(order)}
                prepMin={prepMinutes[sub.vendorId] ?? 10}
                now={now}
                onShowToken={() =>
                  setSpotlight({
                    token: sub.token,
                    pickupCode: sub.pickupCode,
                    vendorName: sub.vendorName,
                    displayName,
                    dailyNo: session?.dailyNo ?? 0,
                    tableLabel: session?.tableLabel ?? sub.tableLabel,
                    ready: sub.status === 'READY',
                  })
                }
                onReport={() =>
                  setReport({
                    orderId: sub.orderId,
                    subOrderId: sub.id,
                    vendorId: sub.vendorId,
                    vendorName: sub.vendorName,
                  })
                }
              />
            ))}
            {!finished && <PushPrompt />}
            <SignInNudge place="tracking" />
          </div>
        )}
      </Sheet>
      <ReportProblemSheet target={report} onClose={() => setReport(null)} />
      <TokenSpotlight spot={spotlight} onClose={() => setSpotlight(null)} />
    </>
  );
}

function PaymentPending({ order, now }: { order: Order | null; now: number }) {
  const failed = order?.status === 'FAILED' || order?.status === 'EXPIRED';
  if (failed) {
    return (
      <div className="px-4 py-10 text-center" role="alert">
        <p className="text-base font-semibold text-white">Payment didn't go through</p>
        <p className="mt-1 text-sm text-white/75">No shop is making this order. If any amount was debited, it will be refunded automatically.</p>
      </div>
    );
  }
  // A payment normally confirms in seconds. After two minutes say plainly that nothing has arrived.
  if (order && now - order.createdAt > 2 * MINUTE) {
    return (
      <div className="px-4 py-10 text-center" role="status">
        <p className="text-base font-semibold text-white">Not paid yet</p>
        <p className="mt-1 text-sm text-white/75">We have not received your payment, so no shop has started. If you did pay, this screen updates by itself or the money is refunded. If not, open your cart and tap Pay.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center" aria-live="polite">
      <span className="spinner block h-8 w-8 rounded-full border-[3px] border-accent border-r-transparent" aria-hidden />
      <p className="mt-5 text-base font-semibold text-white">Confirming your payment</p>
      <p className="mt-1 text-sm text-white/75">This usually takes a few seconds. Keep this screen open.</p>
    </div>
  );
}

function refundLine(sub: SubOrder): string {
  const r = sub.refund;
  if (r?.status === 'PROCESSED') return `${formatPaise(r.amountPaise)} was refunded to the way you paid.`;
  if (r?.status === 'NOT_REQUIRED') return 'Nothing was charged for it online.';
  return r?.amountPaise ? `Your refund of ${formatPaise(r.amountPaise)} is on its way.` : 'Your refund is on its way.';
}

function statusMessage(sub: SubOrder, displayName: string): string {
  const shop = sub.vendorName ?? 'The shop';
  switch (sub.status) {
    case 'NEW':
      return `Waiting for ${shop} to accept your order.`;
    case 'ACCEPTED':
      return `${shop} accepted your order.`;
    case 'PREPARING':
      return `${shop} is preparing your food.`;
    case 'READY':
      return `${displayName}, your ${shop} order is ready at the counter.`;
    case 'COLLECTED':
      return sub.refund ? `${shop} refunded this order. ${refundLine(sub)}` : 'Collected. Enjoy your meal.';
    case 'REJECTED':
      return `${shop} couldn't take this order${sub.rejectReason ? `: ${sub.rejectReason.toLowerCase()}` : ''}. ${refundLine(sub)}`;
    case 'TIMED_OUT':
      return `${shop} didn't respond in time. ${refundLine(sub)}`;
    case 'CANCELLED':
      return `${shop} cancelled this order${sub.cancelReason ? `: ${sub.cancelReason.toLowerCase()}` : ''}. ${refundLine(sub)}`;
    default:
      return '';
  }
}

interface SubOrderCardProps {
  sub: SubOrder;
  displayName: string;
  order: Order | null | undefined;
  /** What each dish carried in Qrave's fee on this order. */
  fee: number;
  prepMin: number;
  now: number;
  onShowToken: () => void;
  onReport: () => void;
}

const NODES = ['Paid', 'Accepted', 'Cooking', 'Ready'] as const;
const clockTime = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

/** One shop's part of the order, like the canvas (07): big token, where to show it, progress, and the items. */
function SubOrderCard({ sub, order, displayName, fee, prepMin, now, onShowToken, onReport }: SubOrderCardProps) {
  // Only promise an alert with the app closed when this phone has actually switched alerts on.
  const alertsOn = usePushState() === 'on';
  const ready = sub.status === 'READY';
  const done = sub.status === 'COLLECTED';
  const closed = isClosedWithRefund(sub.status);
  const cardRef = useRef<HTMLElement>(null);
  const previousStatus = useRef(sub.status);
  // Which node is current: NEW waits to be accepted, cooking covers accepted and preparing, then ready.
  const current = sub.status === 'NEW' ? 1 : sub.status === 'ACCEPTED' || sub.status === 'PREPARING' ? 2 : 3;
  const placed = sub.ts?.placed ?? now;
  const eta = (sub.ts?.accepted ?? placed) + prepMin * MINUTE;
  const remaining = Math.max(0, Math.ceil((eta - now) / MINUTE));
  const number = String(Number.parseInt(sub.token.split('-').pop() ?? '', 10) || sub.token);
  const count = sub.items.reduce((n, i) => n + i.qty, 0);
  const paid = sub.subtotalPaise + fee * count;
  const headline = ready ? 'Ready for pickup' : done ? 'Collected' : sub.status === 'NEW' ? 'Waiting for the shop' : sub.status === 'ACCEPTED' ? 'Accepted' : 'Being prepared';

  // One small pop the moment this shop's food turns ready; not on first render.
  useEffect(() => {
    if (sub.status === 'READY' && previousStatus.current !== 'READY' && !prefersReducedMotion()) {
      cardRef.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    previousStatus.current = sub.status;
  }, [sub.status]);

  return (
    <article ref={cardRef} className="space-y-3 text-center" aria-label={`${sub.vendorName ?? 'Shop'}, token ${sub.token}`}>
      <p className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-[13.5px] font-bold text-[#7CF0B0]">
        <i className="h-2 w-2 rounded-full bg-[#7CF0B0]" /> Paid {formatPaise(paid)} · order placed {clockTime.format(placed)}
      </p>

      {!closed && (
        <>
          <p className="pt-3 text-[13px] font-extrabold uppercase tracking-[0.18em] text-[#FFB27A]">Your token</p>
          <p className="font-display text-[150px] font-extrabold leading-[0.9] tracking-tight text-accent" aria-hidden>
            {number}
          </p>
          <p className="font-mono text-[14px] font-bold tracking-wider text-white/60">{sub.token}</p>
          {sub.pickupCode && !done && (
            <div className="mx-auto w-fit rounded-[20px] bg-white px-6 py-3 text-ink">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-ink-2">Pickup code</p>
              <p className="font-mono text-[44px] font-extrabold leading-none tracking-[0.12em]">{sub.pickupCode}</p>
              <p className="mt-1.5 text-[13px] text-ink-2">Tell this code at the counter to get your food</p>
            </div>
          )}
          <button type="button" onClick={onShowToken} aria-label={`Show token ${sub.token} full screen`} className="pressable mx-auto flex items-center gap-3 rounded-full bg-white/10 py-2 pl-2 pr-5 text-[15px] font-bold text-white">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-[13px] font-extrabold">{(sub.vendorName ?? 'S').slice(0, 2).toUpperCase()}</span>
            Show this at the {sub.vendorName} counter
          </button>
        </>
      )}

      <div className={cx('rounded-[22px] p-5 text-left', ready ? 'bg-[#E3F6EA]' : closed ? 'bg-danger-tint' : 'bg-[#FFF6EE]')}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wide text-accent-ink">{closed ? 'Update' : 'Now'}</p>
            <h3 className="font-display text-[26px] font-extrabold leading-tight text-ink" aria-live="polite">{closed ? (sub.refund?.status === 'PROCESSED' ? 'Refunded' : sub.refund?.status === 'NOT_REQUIRED' ? 'Not going ahead' : 'Refund on its way') : headline}</h3>
          </div>
          {!closed && !ready && !done && (
            <div className="shrink-0 text-right">
              <p className="font-display text-[26px] font-extrabold leading-tight text-ink">~{remaining} min</p>
              <p className="text-[12px] text-ink-3">ready by {clockTime.format(eta)}</p>
            </div>
          )}
        </div>
        {!closed && (
          <ol className="mt-4 flex items-start" aria-label="Order progress">
            {NODES.map((label, i) => {
              const reached = i < current || (i === current && done) || (i === 3 && ready);
              const isNow = i === current && !done && !(i === 3 && ready);
              return (
                <li key={label} className="relative flex flex-1 flex-col items-center" aria-current={isNow ? 'step' : undefined}>
                  {i > 0 && <span className={cx('absolute left-[-50%] right-[50%] top-[17px] h-1', i <= current ? 'bg-ready' : 'bg-line')} aria-hidden />}
                  <span className={cx('relative z-10 grid h-9 w-9 place-items-center rounded-full', reached ? 'bg-ready text-white' : isNow ? 'bg-accent ring-4 ring-accent/25' : 'bg-line')}>
                    {reached && <Check className="h-4 w-4" strokeWidth={3} />}
                  </span>
                  <span className={cx('mt-2 text-[13px]', isNow ? 'font-extrabold text-accent-ink' : 'font-semibold text-ink-2')}>{label}</span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-4 rounded-[14px] bg-accent-tint px-4 py-3 text-[14px] leading-snug text-ink-2">
          {statusMessage(sub, displayName)}
          {!closed && !done && !ready && (
            <>
              {' '}
              {alertsOn ? 'Your phone gets an alert' : 'Keep Qrave open: it buzzes and flashes'} when token <b className="text-ink">{number}</b> is ready.
            </>
          )}
        </p>
      </div>

      <div className="rounded-[22px] bg-surface p-5 text-left">
        <h3 className="text-[17px] font-extrabold text-ink">
          {count} {count === 1 ? 'item' : 'items'} · {formatPaise(sub.subtotalPaise)}
        </h3>
        <ul className="mt-2.5 space-y-1.5 text-[15px] text-ink">
          {sub.items.map((item, i) => (
            <li key={`${item.id}-${i}`} className="flex justify-between gap-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {item.qty} × {item.name}
                {item.note && <span className="text-ink-3"> · {item.note}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{formatPaise(item.pricePaise * item.qty)}</span>
            </li>
          ))}
          {fee > 0 && (
            <li className="flex justify-between gap-3 text-ink-3">
              <span>Qrave fee · {formatPaise(fee)} × {count}</span>
              <span className="shrink-0 tabular-nums">{formatPaise(fee * count)}</span>
            </li>
          )}
        </ul>
        <ComplaintNote order={order} ticketId={sub.id} />
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => {
              useUi.getState().hide('tracking');
              useUi.getState().showReceipt(sub.orderId);
            }} className="pressable h-12 rounded-[14px] border border-line text-[14.5px] font-bold text-ink">
            Receipt
          </button>
          <button type="button" onClick={onReport} className="pressable h-12 rounded-[14px] border border-line text-[14.5px] font-bold text-ink">
            Report a problem
          </button>
        </div>
      </div>
    </article>
  );
}
