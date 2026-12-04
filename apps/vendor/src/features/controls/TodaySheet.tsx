import { Minus, Plus, Printer } from 'lucide-react';
import { formatPaise, type SubOrder, type Vendor } from '@foodcourt/shared';
import { Sheet, cx, useNow } from '@foodcourt/ui';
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
  CANCELLED: { label: 'Cancelled', tone: 'text-ink-3' },
};

export function TodaySheet({ vendor, open, onClose, onPrint }: { vendor: Vendor; open: boolean; onClose: () => void; onPrint?: (sub: SubOrder) => void }) {
  const subs = useLocal((s) => Object.values(s.subOrders).filter((sub) => sub.vendorId === vendor.id), jsonEqual);
  const now = useNow(60_000, open);
  const stats = todayStats(subs, now);

  return (
    <Sheet open={open} onClose={onClose} title="Today" description={vendor.name}>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Orders collected" value={String(stats.collected)} />
        <Stat label="Collected sales" value={formatPaise(stats.salesPaise)} />
        <Stat
          label="Accept to ready (median)"
          value={stats.medianReadyMin === null ? 'No data yet' : `${Math.round(stats.medianReadyMin)} min`}
          muted={stats.medianReadyMin === null}
        />
        <Stat label="Rejected or missed" value={String(stats.rejected)} warn={stats.rejected > 0} />
      </dl>

      <section aria-labelledby="source-split-title" className="mt-4 rounded-card bg-surface-2 p-4">
        <h3 id="source-split-title" className="text-sm font-semibold text-ink">
          Sales by source
        </h3>
        <dl className="mt-2.5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-[10px] bg-surface p-3 ring-1 ring-inset ring-line/80">
            <dt className="text-xs font-medium text-ink-3">App orders</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.appOrders}</dd>
            <dd className="mt-0.5 text-xs font-medium tabular-nums text-ink-2">{formatPaise(stats.appSalesPaise)}</dd>
          </div>
          <div className="rounded-[10px] bg-surface p-3 ring-1 ring-inset ring-line/80">
            <dt className="text-xs font-medium text-ink-3">Counter orders</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.counterOrders}</dd>
            <dd className="mt-0.5 text-xs font-medium tabular-nums text-ink-2">{formatPaise(stats.counterSalesPaise)}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="prep-title" className="mt-5 flex items-center justify-between gap-4 rounded-card p-4 ring-1 ring-inset ring-line">
        <div className="min-w-0">
          <h3 id="prep-title" className="text-base font-semibold text-ink">
            Usual prep time
          </h3>
          <p className="mt-0.5 text-sm text-ink-3">Diners see this as their typical wait.</p>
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
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-card ring-1 ring-inset ring-line">
          {stats.finished.map((sub) => (
            <FinishedRow key={sub.id} sub={sub} onPrint={onPrint} />
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function Stat({ label, value, muted, warn }: { label: string; value: string; muted?: boolean; warn?: boolean }) {
  return (
    <div className="rounded-card bg-surface-2 p-4">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd
        className={cx(
          'mt-1 font-semibold tabular-nums tracking-tight',
          muted ? 'text-base text-ink-3' : 'text-2xl',
          warn ? 'text-danger' : !muted && 'text-ink'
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

function FinishedRow({ sub, onPrint }: { sub: SubOrder; onPrint?: (sub: SubOrder) => void }) {
  const outcome = OUTCOME[sub.status] ?? { label: sub.status, tone: 'text-ink-3' };
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="w-20 shrink-0">
        <div className="flex items-center gap-1.5">
          <p className="font-mono text-base font-semibold text-ink">{sub.token}</p>
          {sub.source === 'counter' && (
            <span className="rounded bg-prep-tint px-1 py-0.5 text-[10px] font-semibold text-prep ring-1 ring-inset ring-prep/20">
              Counter
            </span>
          )}
        </div>
        <p className="text-xs tabular-nums text-ink-3">{formatTime(sub.ts.placed)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-ink-2">{sub.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>
        <p className={cx('text-xs font-medium', outcome.tone)}>
          {outcome.label}
          {sub.rejectReason && `: ${sub.rejectReason}`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <p className="text-sm font-semibold tabular-nums text-ink">{formatPaise(sub.subtotalPaise)}</p>
        {onPrint && (
          <button
            type="button"
            onClick={() => onPrint(sub)}
            aria-label={`Print bill for ${sub.token}`}
            title="Print bill / coupon"
            className="pressable grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-ink-2 transition-colors hover:bg-line/60 hover:text-ink"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>
    </li>
  );
}
