import { Minus, Plus, Trash2 } from 'lucide-react';
import { cx } from './utils';
import { word } from './words';

interface QtyStepperProps {
  qty: number;
  itemName: string;
  onIncrement: () => void;
  onDecrement: () => void;
  tone?: 'accent' | 'outline';
  /** Show a bin instead of the minus when one is left, so it reads as "remove". */
  trashAtOne?: boolean;
  className?: string;
}

export function QtyStepper({ qty, itemName, onIncrement, onDecrement, tone = 'accent', trashAtOne = false, className }: QtyStepperProps) {
  const toneClass =
    tone === 'accent' ? 'bg-accent-ink text-white' : 'bg-surface text-ink ring-1 ring-inset ring-line-strong';
  return (
    <div className={cx('flex min-h-11 items-center justify-between rounded-full', toneClass, className)}>
      <button
        type="button"
        onClick={onDecrement}
        aria-label={word(qty === 1 ? 'Remove {dish}' : 'One less {dish}', { dish: itemName })}
        className="pressable grid h-11 w-11 place-items-center rounded-full"
      >
        {trashAtOne && qty === 1 ? <Trash2 className="h-4 w-4 text-danger" strokeWidth={2.25} /> : <Minus className="h-4 w-4" strokeWidth={2.25} />}
      </button>
      <span className="min-w-[1.25rem] overflow-hidden text-center text-base font-semibold tabular-nums" aria-live="polite">
        <span key={qty} className="tick inline-block">
          {qty}
        </span>
      </span>
      <button
        type="button"
        onClick={onIncrement}
        aria-label={word('One more {dish}', { dish: itemName })}
        className="pressable grid h-11 w-11 place-items-center rounded-full"
      >
        <Plus className="h-4 w-4" strokeWidth={2.25} />
      </button>
    </div>
  );
}
