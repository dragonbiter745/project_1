import { useState } from 'react';
import { refundOrder } from '@foodcourt/firebase-client/ops';
import { Button, PinField, run } from '@foodcourt/ui';

const DEFAULT_MESSAGE = 'Sorry about this. We have refunded your order.';

/** "Refund this order?": a message for the customer and one clear confirmation, because it cannot be undone. */
export function RefundForm({ subOrderId, pins = false, onDone, onCancel }: { subOrderId: string; /** The shop uses staff PINs: the refund needs one. */ pins?: boolean; onDone: () => void; onCancel: () => void }) {
  const [text, setText] = useState(DEFAULT_MESSAGE);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    const ok = await run(refundOrder(subOrderId, text.trim(), pins ? pin : undefined));
    setBusy(false);
    if (ok) onDone();
    else setPin('');
  };
  return (
    <form
      className="rounded-card bg-danger-tint p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <p className="text-base font-bold text-ink">Refund this order in full?</p>
      <p className="mt-1 text-sm text-ink-2">The customer gets back everything they paid for it, the same way they paid. The shop pays: it comes off the shop's payout. This can't be undone.</p>
      <label className="mt-3 block text-sm font-medium text-ink" htmlFor={`refund-${subOrderId}`}>
        Message to the customer
      </label>
      <textarea
        id={`refund-${subOrderId}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={300}
        rows={2}
        className="mt-1.5 w-full rounded-field bg-surface px-3.5 py-2.5 text-sm text-ink outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-accent/60"
      />
      {pins && (
        <div className="mt-3">
          <PinField value={pin} onChange={setPin} hint="Your name goes on record with this refund." />
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Don't refund
        </Button>
        <Button type="submit" variant="accent" loading={busy} disabled={text.trim().length < 3 || (pins && pin.length < 4)}>
          Yes, refund
        </Button>
      </div>
    </form>
  );
}
