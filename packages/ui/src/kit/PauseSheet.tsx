import { useEffect, useState } from 'react';
import { PAUSE_REASONS } from '@foodcourt/shared';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { cx } from './utils';

const OPTIONS: Array<{ label: string; minutes: number | null }> = [
  { label: '15 minutes', minutes: 15 },
  { label: '30 minutes', minutes: 30 },
  { label: '1 hour', minutes: 60 },
  { label: 'Until I resume', minutes: null },
];

export function PauseSheet({
  shopName,
  open,
  onClose,
  onPause,
}: {
  shopName: string;
  open: boolean;
  onClose: () => void;
  onPause: (until: number | null, reason: string | null) => void;
}) {
  const [choice, setChoice] = useState(0);
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setChoice(0);
    setReason(null);
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Pause online orders?"
      description={`Customers can still look at ${shopName}'s menu but can't order online. You can still take cash and UPI orders at the counter, and orders already placed stay on the board.`}
      footer={
        <Button
          variant="accent"
          size="lg"
          block
          onClick={() => {
            const minutes = OPTIONS[choice]?.minutes ?? null;
            onPause(minutes === null ? null : Date.now() + minutes * 60_000, reason);
          }}
        >
          Pause online orders
        </Button>
      }
    >
      <h3 className="mb-2 text-[0.9375rem] font-bold text-ink">For how long?</h3>
      <div role="radiogroup" aria-label="Pause for" className="grid grid-cols-2 gap-2">
        {OPTIONS.map((option, i) => (
          <button
            key={option.label}
            type="button"
            role="radio"
            aria-checked={choice === i}
            onClick={() => setChoice(i)}
            className={cx(
              'pressable h-16 rounded-card px-4 text-md font-semibold ring-1 ring-inset transition-colors duration-150',
              choice === i ? 'bg-accent-tint text-ink ring-accent-line' : 'bg-surface-2 text-ink-2 ring-line'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {(OPTIONS[choice]?.minutes ?? null) !== null && <p className="mt-2 text-[0.8125rem] text-ink-3">Orders start again by themselves when the time is up.</p>}
      <h3 className="mb-2 mt-5 text-[0.9375rem] font-bold text-ink">
        Why? <span className="font-normal text-ink-3">The shop owner and the court manager see this. Customers don't.</span>
      </h3>
      <div className="flex flex-wrap gap-2">
        {PAUSE_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(reason === r ? null : r)}
            className={cx('pressable h-11 rounded-full px-4 text-[0.9375rem] font-semibold ring-1 ring-inset', reason === r ? 'bg-accent-tint text-ink ring-accent-line' : 'bg-surface text-ink-2 ring-line-strong')}
          >
            {r}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
