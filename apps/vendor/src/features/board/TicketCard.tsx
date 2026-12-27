import { memo, useState } from 'react';
import { Clock, Printer } from 'lucide-react';
import { acceptDeadline, readyBy, type SubOrder } from '@foodcourt/shared';
import { cx } from '@foodcourt/ui';
import { PickupCode, customerOf } from './PickupCode';

export interface TicketCardProps {
  sub: SubOrder;
  now: number;
  /** The shop's time to accept, and the usual minutes customers were told. */
  acceptSlaSec: number;
  prepMin: number;
  /** Phone layout: tighter spacing and long orders folded after a few lines. */
  compact?: boolean;
  /** Rush layout for new orders: one short card each, so more of them fit on the screen. */
  dense?: boolean;
  onAccept: (sub: SubOrder) => void;
  onReject: (sub: SubOrder) => void;
  onReady: (sub: SubOrder) => void;
  onCollect: (sub: SubOrder) => void;
  onNotCollected: (sub: SubOrder) => void;
  onAddTime: (sub: SubOrder) => void;
  onPrint?: (sub: SubOrder) => void;
}

// PRD FR-V1: colour escalates at 2 / 5 / 10 minutes since the order was placed.
function urgency(minutes: number): string {
  if (minutes >= 10) return 'bg-[#B3261E] text-white';
  if (minutes >= 5) return 'bg-[#FFE08A] text-[#6B4A00]';
  if (minutes >= 2) return 'bg-[#FFF0C2] text-[#7A4E00]';
  return 'bg-[#EDE3D8] text-ink-2';
}

const FOLD_AFTER = 3;
const NOBODY_CAME_MS = 15 * 60_000;
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;
const timeOfDay = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Time left to accept before the customer is refunded; red in the last minute. Counter orders have no deadline. */
function Countdown({ sub, now, acceptSlaSec }: { sub: SubOrder; now: number; acceptSlaSec: number }) {
  if (sub.source === 'counter') return <span className="shrink-0 rounded-full bg-ink px-3 py-1 text-[0.8125rem] font-extrabold text-white">Counter</span>;
  const left = Math.max(0, acceptDeadline(sub, acceptSlaSec) - now);
  const last = left < 60_000;
  return (
    <span className={cx('shrink-0 rounded-full px-3 py-1 font-mono text-[0.875rem] font-extrabold tabular-nums', last ? 'bg-[#B3261E] text-white' : 'bg-ink text-white')}>
      {left === 0 ? 'Refunding' : `${clock(left)} left`}
    </span>
  );
}

const Note = ({ text }: { text: string }) => (
  <p className="mt-1 inline-block rounded-md bg-[#FFE08A] px-2 py-1 text-[0.8125rem] font-bold text-[#6B4A00] [overflow-wrap:anywhere]">
    <span className="font-semibold">Customer note:</span> “{text}”
  </p>
);

export const TicketCard = memo(function TicketCard({ sub, now, acceptSlaSec, prepMin, compact, dense, onAccept, onReject, onReady, onCollect, onNotCollected, onAddTime, onPrint }: TicketCardProps) {
  const [expanded, setExpanded] = useState(false);
  const items = compact && !expanded ? sub.items.slice(0, FOLD_AFTER) : sub.items;
  const folded = sub.items.length - items.length;
  const elapsed = Math.max(0, now - sub.ts.placed);
  const minutes = Math.floor(elapsed / 60_000);
  const isNew = sub.status === 'NEW';
  const isReady = sub.status === 'READY';
  const who = customerOf(sub);

  if (isReady) {
    // The wait that matters here is how long the food has been sitting, not when it was ordered.
    const waiting = Math.max(0, now - (sub.ts.ready ?? sub.ts.placed));
    return (
      <article aria-label={`Order ${sub.token}, ready`} className="ticket-in rounded-[20px] bg-white/70 p-4 text-center ring-1 ring-inset ring-ready/20">
        <p className="font-mono text-[2.125rem] font-extrabold leading-none tracking-tight text-ready">{sub.token}</p>
        {who && <p className="mt-2 text-[1.125rem] font-extrabold leading-tight text-ink [overflow-wrap:anywhere]">{who}</p>}
        {sub.pickupCode && (
          <>
            <PickupCode code={sub.pickupCode} size="lg" className="mt-2.5" />
            <p className="mt-1.5 text-[0.7812rem] font-semibold text-ink-2">Ask for the code. Hand over only if it matches.</p>
          </>
        )}
        <p className="mt-2 text-[0.875rem] font-semibold leading-snug text-ink-2">{sub.items.map((i) => `${i.qty}× ${i.name}`).join(' + ')}</p>
        <p className={cx('mt-1 text-[0.8125rem]', waiting >= NOBODY_CAME_MS ? 'font-bold text-danger' : 'text-ink-2')}>on the counter for {clock(waiting)}</p>
        <button type="button" onClick={() => onCollect(sub)} className="pressable mt-3 h-[52px] w-full rounded-[14px] bg-white text-[1rem] font-extrabold text-ready ring-[1.5px] ring-ready">
          Collected
        </button>
        {waiting >= NOBODY_CAME_MS && (
          <button type="button" onClick={() => onNotCollected(sub)} className="pressable mt-2 h-11 w-full rounded-[14px] text-[0.875rem] font-bold text-ink-2 ring-1 ring-inset ring-line-strong">
            Nobody came for it
          </button>
        )}
      </article>
    );
  }

  if (isNew && dense) {
    return (
      <article aria-label={`Order ${sub.token}, new`} className="ticket-alert relative flex gap-3 rounded-[16px] bg-surface p-2.5 pl-3.5 shadow-card ring-2 ring-inset ring-accent">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <p className="font-mono text-[1.375rem] font-extrabold leading-none tracking-tight text-ink">{sub.token}</p>
            <Countdown sub={sub} now={now} acceptSlaSec={acceptSlaSec} />
            {who && <p className="min-w-0 truncate text-[0.875rem] font-bold text-ink-2">{who}</p>}
          </div>
          <p className="mt-1.5 text-[0.9375rem] font-bold leading-snug text-ink [overflow-wrap:anywhere]">
            {sub.items.map((i, n) => (
              <span key={`${i.id}-${n}`}>
                {n > 0 && <span className="text-ink-3"> · </span>}
                <span className="font-mono">{i.qty}×</span> {i.name}
                {i.note && <span className="rounded bg-[#FFE08A] px-1 text-[0.8125rem] text-[#6B4A00]"> note: “{i.note}”</span>}
              </span>
            ))}
          </p>
        </div>
        <div className="flex w-[104px] shrink-0 flex-col gap-1.5">
          <button type="button" onClick={() => onAccept(sub)} aria-label={`Accept ${sub.token}`} className="pressable h-11 rounded-[12px] bg-accent text-[0.9375rem] font-extrabold text-ink">
            Accept
          </button>
          <button type="button" onClick={() => onReject(sub)} aria-label={`Reject ${sub.token}`} className="pressable h-11 rounded-[12px] bg-[#FDE2E2] text-[0.875rem] font-extrabold text-[#8A1C16] ring-1 ring-inset ring-[#F4B6B2]">
            Reject
          </button>
        </div>
      </article>
    );
  }

  const promised = readyBy(sub, prepMin);
  const late = !isNew && sub.source !== 'counter' && now > promised;

  return (
    <article
      aria-label={`Order ${sub.token}, ${isNew ? 'new' : 'cooking'}`}
      className={cx('relative overflow-hidden rounded-[20px] bg-surface shadow-card', isNew ? 'ticket-alert ring-2 ring-inset ring-accent' : 'ticket-in ring-1 ring-inset ring-line/70')}
    >
      <header className={cx('flex items-start justify-between gap-3 px-4', compact ? 'py-3' : 'py-3.5', isNew && 'bg-[#FFE3C8]')}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className={cx('font-mono font-extrabold leading-none tracking-tight text-ink', compact ? 'text-[1.625rem]' : 'text-[1.875rem]')}>{sub.token}</p>
            <PickupCode code={sub.pickupCode} />
          </div>
          {who && <p className="mt-2 text-[1.0625rem] font-extrabold leading-tight text-ink [overflow-wrap:anywhere]">{who}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onPrint && (
            <button
              type="button"
              onClick={() => onPrint(sub)}
              aria-label={`Print bill for ${sub.token}`}
              title="Print bill / coupon"
              className="pressable grid h-11 w-11 place-items-center rounded-full bg-white/70 text-ink-2 transition-colors hover:bg-white hover:text-ink"
            >
              <Printer className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>
          )}
          {isNew ? (
            <Countdown sub={sub} now={now} acceptSlaSec={acceptSlaSec} />
          ) : (
            <span aria-label={`Placed ${minutes} minutes ago`} className={cx('shrink-0 rounded-full px-3 py-1 font-mono text-[0.875rem] font-extrabold tabular-nums transition-colors duration-500', urgency(minutes))}>
              {clock(elapsed)}
            </span>
          )}
        </div>
      </header>

      <ul className="space-y-2.5 px-4 py-3.5">
        {items.map((item, i) => (
          <li key={`${item.id}-${i}`} className="flex gap-3">
            <span className={cx('grid h-8 min-w-8 shrink-0 place-items-center rounded-[9px] px-1.5 font-mono text-[1rem] font-extrabold tabular-nums', isNew ? 'bg-ink text-white' : 'bg-[#EDE3D8] text-ink')}>{item.qty}</span>
            <div className="min-w-0 pt-1">
              <p className="text-[1.0625rem] font-bold leading-snug text-ink [overflow-wrap:anywhere]">{item.name}</p>
              {item.note && <Note text={item.note} />}
            </div>
          </li>
        ))}
        {folded > 0 && (
          <li>
            <button type="button" aria-expanded={false} onClick={() => setExpanded(true)} className="pressable h-11 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink-2 transition-colors hover:bg-line/60">
              +{folded} more {folded === 1 ? 'dish' : 'dishes'}
              {sub.items.slice(FOLD_AFTER).some((i) => i.note) && <b className="ml-1 text-[#6B4A00]">with a note</b>}
            </button>
          </li>
        )}
      </ul>

      <footer className="px-4 pb-4">
        {isNew && (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => onReject(sub)} className="pressable h-[52px] rounded-[14px] bg-[#FDE2E2] px-4 text-[0.9375rem] font-extrabold text-[#8A1C16] ring-1 ring-inset ring-[#F4B6B2]">
              Reject
            </button>
            <button type="button" onClick={() => onAccept(sub)} className="pressable h-[52px] rounded-[14px] bg-accent px-2 text-[0.9375rem] font-extrabold leading-tight text-ink">
              Accept · start cooking
            </button>
          </div>
        )}
        {(sub.status === 'ACCEPTED' || sub.status === 'PREPARING') && (
          <>
            {sub.source !== 'counter' && (
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className={cx('text-[0.8438rem]', late ? 'font-bold text-danger' : 'text-ink-2')}>
                  {late ? 'Late. Customer was told' : 'Customer told ready by'} {timeOfDay.format(promised)}
                </p>
                <button type="button" onClick={() => onAddTime(sub)} aria-label={`Add 5 minutes to ${sub.token}`} className="pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.875rem] font-bold text-ink ring-1 ring-inset ring-line-strong">
                  <Clock className="h-4 w-4" /> +5 min
                </button>
              </div>
            )}
            {/* Ran out mid-rush: the kitchen can still give up on a ticket it accepted, and the diner is refunded. */}
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <button type="button" onClick={() => onReject(sub)} className="pressable h-[52px] rounded-[14px] bg-[#FDE2E2] px-3 text-[0.9375rem] font-extrabold text-[#8A1C16] ring-1 ring-inset ring-[#F4B6B2]">
                Can't make
              </button>
              <button type="button" onClick={() => onReady(sub)} className="pressable h-[52px] rounded-[14px] bg-[#197F46] px-2 text-[0.9375rem] font-extrabold leading-tight text-white">
                Ready · call {sub.token}
              </button>
            </div>
          </>
        )}
      </footer>
    </article>
  );
});
