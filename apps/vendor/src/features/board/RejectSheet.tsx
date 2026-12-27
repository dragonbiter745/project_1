import { useEffect, useState } from 'react';
import { formatPaise, type SubOrder } from '@foodcourt/shared';
import { PinField, Sheet, cx } from '@foodcourt/ui';

const RAN_OUT = 'Ran out of this dish';
const REASONS = [RAN_OUT, 'Kitchen too busy right now', 'Closing for the day', 'Customer asked to cancel'] as const;

export interface Rejection {
  sub: SubOrder;
  reason: string;
  /** Dishes to take off the menu for today at the same time. */
  soldOut: string[];
  pin?: string;
}

export function RejectSheet({
  sub,
  pins,
  onClose,
  onConfirm,
}: {
  sub: SubOrder | null;
  /** The shop uses staff PINs. */
  pins: boolean;
  onClose: () => void;
  /** Resolves false when it did not go through (a wrong PIN): the sheet stays open. */
  onConfirm: (r: Rejection) => Promise<boolean>;
}) {
  // Till orders took no online money: nothing is refunded by itself, so staff must hand it back.
  const till = sub?.paymentMode === 'COUNTER';
  const needsPin = Boolean(pins && sub && (till || sub.status !== 'NEW'));
  const [reason, setReason] = useState<string | null>(null);
  const [out, setOut] = useState<string[]>([]);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sub) return;
    setReason(null);
    setOut([]);
    setPin('');
    setBusy(false);
  }, [sub]);

  const dishes = sub ? [...new Map(sub.items.map((i) => [i.id, i.name])).entries()] : [];
  const ranOut = reason === RAN_OUT;
  const pick = (r: string) => {
    setReason(r);
    // With one dish on the ticket it is that dish; with more, the cook says which.
    setOut(r === RAN_OUT && dishes.length === 1 ? [dishes[0]![0]] : []);
  };
  const ready = Boolean(reason) && (!needsPin || pin.length >= 4) && !busy;

  const confirm = async () => {
    if (!sub || !reason || !ready) return;
    setBusy(true);
    const names = dishes.filter(([id]) => out.includes(id)).map(([, name]) => name);
    const said = ranOut && names.length ? `Ran out of ${names.join(', ')}`.slice(0, 200) : reason;
    const ok = await onConfirm({ sub, reason: said, soldOut: ranOut ? out : [], ...(needsPin ? { pin } : {}) });
    setBusy(false);
    if (!ok) setPin('');
  };

  return (
    <Sheet
      open={sub !== null}
      onClose={onClose}
      title={sub ? (sub.status === 'NEW' ? `Reject order ${sub.token}?` : `Can't make ${sub.token}?`) : 'Reject order'}
      description={sub ? sub.items.map((i) => `${i.qty} × ${i.name}`).join(', ') : undefined}
      footer={
        <div className="grid grid-cols-2 gap-3 pb-1">
          <button type="button" onClick={onClose} className="pressable h-14 rounded-[16px] bg-surface text-[1rem] font-extrabold text-ink ring-1 ring-inset ring-line-strong">
            Keep order
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={() => void confirm()}
            className={cx('pressable h-14 rounded-[16px] text-[1rem] font-extrabold ring-1 ring-inset', ready ? 'bg-[#FDE2E2] text-[#8A1C16] ring-[#F4B6B2]' : 'bg-surface text-ink-3 ring-line-strong')}
          >
            {busy ? 'Working…' : till ? 'Cancel order' : sub?.status === 'NEW' ? 'Reject and refund' : 'Cancel and refund'}
          </button>
        </div>
      }
    >
      <p className="mb-5 flex items-start gap-2.5 text-[0.9375rem] leading-snug text-ink">
        <span aria-hidden className="mt-0.5 text-ready">↩</span>
        <span>{sub && till ? <b>Give {formatPaise(sub.subtotalPaise)} back to the customer yourself{sub.paymentMethod === 'upi_direct' ? ' by UPI' : ' in cash'}. Qrave can't refund this order.</b> : 'The customer gets their money back automatically and sees your reason.'}</span>
      </p>
      <fieldset>
        <legend className="mb-3 text-[0.9375rem] font-extrabold text-ink">Why? Pick one</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {REASONS.map((option) => {
            const selected = reason === option;
            return (
              <label key={option} className={cx('pressable flex h-16 cursor-pointer items-center gap-3 rounded-[16px] bg-surface px-4 ring-1 ring-inset transition-colors duration-150', selected ? 'ring-2 ring-[#B3261E]' : 'ring-line-strong')}>
                <input type="radio" name="reject-reason" checked={selected} onChange={() => pick(option)} className="h-5 w-5 accent-[#B3261E]" />
                <span className="text-[1rem] font-bold text-ink">{option}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {ranOut && (
        <fieldset className="mt-5">
          <legend className="mb-2 text-[0.9375rem] font-extrabold text-ink">What ran out? It shows as sold out for the rest of today.</legend>
          <div className="space-y-2">
            {dishes.map(([id, name]) => (
              <label key={id} className="pressable flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-4 py-2 ring-1 ring-inset ring-line-strong">
                <input type="checkbox" checked={out.includes(id)} onChange={(e) => setOut((o) => (e.target.checked ? [...o, id] : o.filter((x) => x !== id)))} className="h-5 w-5 accent-[#B3261E]" />
                <span className="text-[1rem] font-semibold text-ink">{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {needsPin && (
        <div className="mt-5">
          <PinField value={pin} onChange={setPin} hint={till ? 'Someone who can approve cash given back must enter it.' : 'Your name goes on record with this refund.'} />
        </div>
      )}
    </Sheet>
  );
}
