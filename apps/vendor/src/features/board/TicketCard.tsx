import { memo, useState } from 'react';
import { Printer } from 'lucide-react';
import type { SubOrder } from '@foodcourt/shared';
import { cx } from '@foodcourt/ui';
import { PickupCode, customerOf } from './PickupCode';

export interface TicketCardProps {
  sub: SubOrder;
  now: number;
  /** Phone layout: tighter spacing and long orders folded after a few lines. */
  compact?: boolean;
  onAccept: (sub: SubOrder) => void;
  onReject: (sub: SubOrder) => void;
  onReady: (sub: SubOrder) => void;
  onCollect: (sub: SubOrder) => void;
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
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;
const waiting = (ms: number) => `waiting ${clock(ms)}`;

export const TicketCard = memo(function TicketCard({ sub, now, compact, onAccept, onReject, onReady, onCollect, onPrint }: TicketCardProps) {
  const [expanded, setExpanded] = useState(false);
  const items = compact && !expanded ? sub.items.slice(0, FOLD_AFTER) : sub.items;
  const folded = sub.items.length - items.length;
  const elapsed = Math.max(0, now - sub.ts.placed);
  const minutes = Math.floor(elapsed / 60_000);
  const isNew = sub.status === 'NEW';
  const isReady = sub.status === 'READY';
  const who = customerOf(sub);

  if (isReady) {
    return (
      <article aria-label={`Order ${sub.token}`} className="ticket-in rounded-[20px] bg-white/70 p-4 text-center ring-1 ring-inset ring-ready/20">
        <p className="font-mono text-[34px] font-extrabold leading-none tracking-tight text-ready">{sub.token}</p>
        {who && <p className="mt-2 text-[18px] font-extrabold leading-tight text-ink [overflow-wrap:anywhere]">{who}</p>}
        {sub.pickupCode && (
          <>
            <PickupCode code={sub.pickupCode} size="lg" className="mt-2.5" />
            <p className="mt-1.5 text-[12.5px] font-semibold text-ink-2">Ask for the code. Hand over only if it matches.</p>
          </>
        )}
        <p className="mt-2 text-[13px] leading-snug text-ready/90">
          {sub.items.map((i) => `${i.qty}× ${i.name}`).join(' + ')}
        </p>
        <p className="mt-1 text-[12px] text-ready/80">{waiting(elapsed)}</p>
        <button type="button" onClick={() => onCollect(sub)} className="pressable mt-3 h-12 w-full rounded-[14px] bg-white text-[16px] font-extrabold text-ready ring-[1.5px] ring-ready">
          Collected
        </button>
      </article>
    );
  }

  return (
    <article
      aria-label={`Order ${sub.token}`}
      className={cx('relative overflow-hidden rounded-[20px] bg-surface shadow-card', isNew ? 'ticket-alert ring-2 ring-inset ring-accent' : 'ticket-in ring-1 ring-inset ring-line/70')}
    >
      <header className={cx('flex items-start justify-between gap-3 px-4', compact ? 'py-3' : 'py-3.5', isNew && 'bg-[#FFE3C8]')}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className={cx('font-mono font-extrabold leading-none tracking-tight text-ink', compact ? 'text-[26px]' : 'text-[30px]')}>{sub.token}</p>
            <PickupCode code={sub.pickupCode} />
          </div>
          {who && <p className="mt-2 text-[17px] font-extrabold leading-tight text-ink [overflow-wrap:anywhere]">{who}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onPrint && (
            <button
              type="button"
              onClick={() => onPrint(sub)}
              aria-label={`Print bill for ${sub.token}`}
              title="Print bill / coupon"
              className="pressable grid h-8 w-8 place-items-center rounded-full bg-white/70 text-ink-2 transition-colors hover:bg-white hover:text-ink"
            >
              <Printer className="h-4 w-4" strokeWidth={2} />
            </button>
          )}
          <span aria-label={`Placed ${minutes} minutes ago`} className={cx('shrink-0 rounded-full px-3 py-1 font-mono text-[14px] font-extrabold tabular-nums transition-colors duration-500', isNew ? 'bg-ink text-white' : urgency(minutes))}>
            {clock(elapsed)}
          </span>
        </div>
      </header>

      <ul className="space-y-2.5 px-4 py-3.5">
        {items.map((item, i) => (
          <li key={`${item.id}-${i}`} className="flex gap-3">
            <span className={cx('grid h-8 min-w-8 shrink-0 place-items-center rounded-[9px] px-1.5 font-mono text-[16px] font-extrabold tabular-nums', isNew ? 'bg-ink text-white' : 'bg-[#EDE3D8] text-ink')}>{item.qty}</span>
            <div className="min-w-0 pt-1">
              <p className="text-[17px] font-bold leading-snug text-ink [overflow-wrap:anywhere]">{item.name}</p>
              {item.note && <p className="mt-1 inline-block rounded-md bg-[#FFE08A] px-2 py-1 text-[13px] font-bold text-[#6B4A00]">“{item.note}”</p>}
            </div>
          </li>
        ))}
        {folded > 0 && (
          <li>
            <button type="button" aria-expanded={false} onClick={() => setExpanded(true)} className="pressable h-8 rounded-full bg-surface-2 px-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-line/60">
              +{folded} more {folded === 1 ? 'item' : 'items'}
            </button>
          </li>
        )}
      </ul>

      <footer className="px-4 pb-4">
        {isNew && (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => onReject(sub)} className="pressable h-[52px] rounded-[14px] bg-[#FDE2E2] px-5 text-[16px] font-extrabold text-[#8A1C16] ring-1 ring-inset ring-[#F4B6B2]">
              Reject
            </button>
            <button type="button" onClick={() => onAccept(sub)} className="pressable h-[52px] rounded-[14px] bg-accent text-[16px] font-extrabold text-ink">
              Accept · start cooking
            </button>
          </div>
        )}
        {(sub.status === 'ACCEPTED' || sub.status === 'PREPARING') && (
          // Ran out mid-rush: the kitchen can still give up on a ticket it accepted, and the diner is refunded.
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => onReject(sub)} className="pressable h-[52px] rounded-[14px] bg-[#FDE2E2] px-4 text-[15px] font-extrabold text-[#8A1C16] ring-1 ring-inset ring-[#F4B6B2]">
              Can't make
            </button>
            <button type="button" onClick={() => onReady(sub)} className="pressable h-[52px] rounded-[14px] bg-[#1E9A55] text-[16px] font-extrabold text-white">
              Ready · call {sub.token}
            </button>
          </div>
        )}
      </footer>
    </article>
  );
});
