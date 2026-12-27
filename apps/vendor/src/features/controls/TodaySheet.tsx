import { useState } from 'react';
import { RefundForm } from '@foodcourt/finance-ui/complaints';
import { Minus, Plus, Printer } from 'lucide-react';
import { formatPaise, type SubOrder, type Vendor } from '@foodcourt/shared';
import { Button, Sheet, cx, useNow } from '@foodcourt/ui';
import { customerOf } from '../board/PickupCode';
import { run } from '@foodcourt/ui';
import { setPrepMinutes } from '@foodcourt/firebase-client/ops';
import { jsonEqual, useLocal } from '../../lib/store';
import { todayStats } from '@foodcourt/shared';

const formatTime = (ms: number) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(ms);

const OUTCOME: Record<string, { label: string; tone: string }> = {
  COLLECTED: { label: 'Collected', tone: 'text-ready' },
  REJECTED: { label: 'Rejected', tone: 'text-danger' },
  TIMED_OUT: { label: 'Not accepted in time', tone: 'text-danger' },
  CANCELLED: { label: 'Cancelled', tone: 'text-danger' },
};

/** `money`: the day's totals, for the owner's and the manager's login only. Kitchen staff see order counts (ADR 031). */
export function TodaySheet({ vendor, money, pins, open, onClose, onPrint }: { vendor: Vendor; money: boolean; pins: boolean; open: boolean; onClose: () => void; onPrint?: (sub: SubOrder) => void }) {
  const subs = useLocal((s) => Object.values(s.subOrders).filter((sub) => sub.vendorId === vendor.id), jsonEqual);
  const now = useNow(60_000, open);
  const stats = todayStats(subs, now);

  return (
    <Sheet open={open} onClose={onClose} title="Today" description={vendor.name}>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Orders collected" value={String(stats.collected)} />
        <Stat label="Cooking right now" value={String(subs.filter((x) => x.status === 'ACCEPTED' || x.status === 'PREPARING').length)} />
        <Stat
          label="Accept to ready (median)"
          value={stats.medianReadyMin === null ? 'No data yet' : `${Math.round(stats.medianReadyMin)} min`}
          muted={stats.medianReadyMin === null}
        />
        <Stat label="Rejected or missed" value={String(stats.rejected)} warn={stats.rejected > 0} />
        {stats.cancelled > 0 && <Stat label="Cancelled after accepting" value={String(stats.cancelled)} warn />}
        {stats.notCollected > 0 && <Stat label="Nobody came for" value={String(stats.notCollected)} />}
      </dl>

      {money && <section aria-labelledby="till-title" className="mt-3 rounded-[18px] border border-line bg-surface p-4">
        <h3 id="till-title" className="text-[0.9375rem] font-extrabold text-ink">
          Money today
        </h3>
        <dl className="mt-1 divide-y divide-line">
          <Money label="Cash in the drawer" m={stats.cash} />
          <Money label="UPI at your counter" m={stats.upi} />
          <Money label="Paid online on Qrave" m={stats.online} hint="Comes to you in your payout" />
          {stats.givenBack.orders > 0 && <Money label="Cancelled at the counter" m={stats.givenBack} hint="Handed back to customers; not counted above" />}
        </dl>
      </section>}

      <section aria-labelledby="source-split-title" className="mt-3 rounded-[18px] border border-line bg-surface p-4">
        <h3 id="source-split-title" className="text-[0.9375rem] font-extrabold text-ink">
          App vs counter
        </h3>
        <div className="mt-2.5 flex h-3.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="bg-accent" style={{ width: `${stats.appOrders + stats.counterOrders ? (stats.appOrders / (stats.appOrders + stats.counterOrders)) * 100 : 0}%` }} />
          <div className="bg-[#1E7A45]" style={{ width: `${stats.appOrders + stats.counterOrders ? (stats.counterOrders / (stats.appOrders + stats.counterOrders)) * 100 : 0}%` }} />
        </div>
        <p className="mt-2 flex justify-between text-[0.8125rem] text-ink-3">
          <span><b className="text-ink">{stats.appOrders}</b> app orders</span>
          <span><b className="text-ink">{stats.counterOrders}</b> counter orders</span>
        </p>
      </section>

      <section aria-labelledby="prep-title" className="mt-3 flex items-center justify-between gap-4 rounded-[18px] border border-line bg-surface p-4">
        <div className="min-w-0">
          <h3 id="prep-title" className="text-base font-semibold text-ink">
            Waiting time customers see
          </h3>
          <p className="mt-0.5 text-sm text-ink-3">Counted from when you accept. Raise it when you are busy.</p>
        </div>
        <div className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2 p-1">
          <StepButton label="Shorter" onClick={() => void run(setPrepMinutes(vendor.id, vendor.defaultPrepMin - 1))} disabled={vendor.defaultPrepMin <= 3}>
            <Minus className="h-4 w-4" strokeWidth={2.25} />
          </StepButton>
          <span className="w-16 text-center font-mono text-lg font-semibold tabular-nums text-ink" aria-live="polite">
            {vendor.defaultPrepMin} min
          </span>
          <StepButton label="Longer" onClick={() => void run(setPrepMinutes(vendor.id, vendor.defaultPrepMin + 1))} disabled={vendor.defaultPrepMin >= 60}>
            <Plus className="h-4 w-4" strokeWidth={2.25} />
          </StepButton>
        </div>
      </section>

      <h3 className="mt-6 text-base font-semibold text-ink">Finished orders</h3>
      {stats.finished.length === 0 ? (
        <p className="mt-2 rounded-card bg-surface-2 p-4 text-sm text-ink-3">Orders appear here once they are collected or rejected.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-surface">
          {stats.finished.map((sub) => (
            <FinishedRow key={sub.id} sub={sub} pins={pins} onPrint={onPrint} />
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function Money({ label, m, hint }: { label: string; m: { orders: number; paise: number }; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="min-w-0 text-[0.9375rem] text-ink">
        {label}
        <span className="block text-[0.8125rem] text-ink-3">
          {m.orders} {m.orders === 1 ? 'order' : 'orders'}
          {hint && ` · ${hint}`}
        </span>
      </dt>
      <dd className="font-mono text-[1.125rem] font-extrabold tabular-nums text-ink">{formatPaise(m.paise)}</dd>
    </div>
  );
}

function Stat({ label, value, muted, warn }: { label: string; value: string; muted?: boolean; warn?: boolean }) {
  return (
    <div className={cx('rounded-[18px] border p-4', warn ? 'border-[#F4B6B2] bg-[#FDE2E2]' : 'border-line bg-surface')}>
      <dt className={cx('text-[0.8125rem]', warn ? 'text-[#8A1C16]' : 'text-ink-3')}>{label}</dt>
      <dd
        className={cx(
          'mt-1 font-mono font-extrabold tabular-nums tracking-tight',
          muted ? 'text-base text-ink-3' : 'text-[2.125rem] leading-tight',
          warn ? 'text-[#B3261E]' : !muted && 'text-ink'
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function StepButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="pressable grid h-11 w-11 place-items-center rounded-full text-ink-2 disabled:opacity-35"
    >
      {children}
    </button>
  );
}

/** What happened to the money of a finished order, in the kitchen's words. */
function refundLabel(sub: SubOrder): string | null {
  const r = sub.refund;
  if (!r || r.status === 'NOT_REQUIRED') return null;
  if (r.status === 'PROCESSED') return `Refunded ${formatPaise(r.amountPaise)}`;
  if (r.status === 'FAILED') return 'Refund failed. The court manager has been told.';
  return 'Refund on its way';
}

function FinishedRow({ sub, pins, onPrint }: { sub: SubOrder; pins: boolean; onPrint?: (sub: SubOrder) => void }) {
  const outcome = sub.notCollected
    ? { label: 'Nobody came for it', tone: 'text-danger' }
    : sub.autoClosed
      ? { label: 'Closed at night, pickup not confirmed', tone: 'text-ink-2' }
      : (OUTCOME[sub.status] ?? { label: sub.status, tone: 'text-ink-3' });
  const [refunding, setRefunding] = useState(false);
  const refund = refundLabel(sub);
  // Only food that was handed over and paid for online; anything the kitchen could not make refunds itself.
  const canRefund = sub.status === 'COLLECTED' && sub.paymentMode === 'ONLINE' && !sub.refund;
  return (
    <li className="px-4 py-3">
    <div className="flex items-start gap-3">
      <div className="w-20 shrink-0">
        <div className="flex items-center gap-1.5">
          <p className="font-mono text-base font-semibold text-ink">{sub.token}</p>
          {sub.source === 'counter' && (
            <span className="rounded bg-prep-tint px-1 py-0.5 text-[0.75rem] font-semibold text-prep ring-1 ring-inset ring-prep/20">
              Counter
            </span>
          )}
        </div>
        <p className="text-xs tabular-nums text-ink-3">{formatTime(sub.ts.placed)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">
          {customerOf(sub)}
          {sub.pickupCode && <span className="font-mono font-medium text-ink-3"> · code {sub.pickupCode}</span>}
        </p>
        <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">{sub.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>
        <p className={cx('text-xs font-medium', outcome.tone)}>
          {outcome.label}
          {(sub.rejectReason ?? sub.cancelReason) && `: ${sub.rejectReason ?? sub.cancelReason}`}
          {sub.cancelledBy && ` (by ${sub.cancelledBy})`}
          {refund && <span className="text-danger"> · {refund}</span>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {canRefund && !refunding && (
          <Button variant="outline" size="sm" onClick={() => setRefunding(true)} aria-label={`Refund ${sub.token}`}>
            Refund
          </Button>
        )}
        {onPrint && (
          <button
            type="button"
            onClick={() => onPrint(sub)}
            aria-label={`Print bill for ${sub.token}`}
            title="Print bill / coupon"
            className="pressable grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-ink-2 transition-colors hover:bg-line/60 hover:text-ink"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>
    </div>
      {refunding && canRefund && (
        <div className="mt-3">
          <RefundForm subOrderId={sub.id} pins={pins} onDone={() => setRefunding(false)} onCancel={() => setRefunding(false)} />
        </div>
      )}
    </li>
  );
}
