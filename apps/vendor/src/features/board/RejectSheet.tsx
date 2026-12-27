import { useEffect, useState } from 'react';
import { formatPaise, type SubOrder } from '@foodcourt/shared';
import { Sheet, cx } from '@foodcourt/ui';

const REASONS = ['Out of ingredients', 'Kitchen too busy right now', 'Closing for the day', 'Item not available'] as const;

export function RejectSheet({
  sub,
  onClose,
  onConfirm,
}: {
  sub: SubOrder | null;
  onClose: () => void;
  onConfirm: (sub: SubOrder, reason: string) => void;
}) {
  // Till orders took no online money: nothing is refunded by itself, so staff must hand it back.
  const till = sub?.paymentMode === 'COUNTER';
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (sub) setReason(null);
  }, [sub]);

  return (
    <Sheet
      open={sub !== null}
      onClose={onClose}
      title={sub ? (sub.status === 'NEW' ? `Reject order ${sub.token}?` : `Can't make ${sub.token}?`) : 'Reject order'}
      description={sub ? sub.items.map((i) => `${i.qty} × ${i.name}`).join(', ') : undefined}
      footer={
        <div className="space-y-2 pb-1">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={onClose} className="pressable h-14 rounded-[16px] bg-surface text-[16px] font-extrabold text-ink ring-1 ring-inset ring-line-strong">
              Keep order
            </button>
            <button
              type="button"
              disabled={!reason}
              onClick={() => sub && reason && onConfirm(sub, reason)}
              className={cx('pressable h-14 rounded-[16px] text-[16px] font-extrabold ring-1 ring-inset', reason ? 'bg-[#FDE2E2] text-[#8A1C16] ring-[#F4B6B2]' : 'bg-surface text-ink-3 ring-line-strong')}
            >
              {till ? 'Reject order' : 'Reject and refund'}
            </button>
          </div>
          <p className="text-center text-[12.5px] text-ink-3">Only one dish ran out? Mark it out of stock from Stock so new diners can't order it.</p>
        </div>
      }
    >
      <p className="mb-5 flex items-start gap-2.5 text-[15px] leading-snug text-ink">
        <span aria-hidden className="mt-0.5 text-ready">↩</span>
        <span>{sub && till ? <b>Give {formatPaise(sub.subtotalPaise)} back to the customer yourself{sub.paymentMethod === 'upi_direct' ? ' by UPI' : ' in cash'}. Qrave can't refund this order.</b> : 'The diner is refunded automatically and sees your reason.'}</span>
      </p>
      <fieldset>
        <legend className="mb-3 text-[15px] font-extrabold text-ink">Why? Pick one</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {REASONS.map((option) => {
            const selected = reason === option;
            return (
              <label
                key={option}
                className={cx(
                  'pressable flex h-16 cursor-pointer items-center gap-3 rounded-[16px] bg-surface px-4 ring-1 ring-inset transition-colors duration-150',
                  selected ? 'ring-2 ring-[#B3261E]' : 'ring-line-strong'
                )}
              >
                <input type="radio" name="reject-reason" checked={selected} onChange={() => setReason(option)} className="h-5 w-5 accent-[#B3261E]" />
                <span className="text-[16px] font-bold text-ink">{option}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </Sheet>
  );
}
