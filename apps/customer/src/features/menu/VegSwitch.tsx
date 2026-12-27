import { cx } from '../../lib/format';
import { t } from '../../lib/i18n';
import { useVeg } from '../../lib/veg';

/** "Veg only", the same choice on every page. The green dot is never the only sign: the words are always there. */
export function VegSwitch({ className }: { className?: string }) {
  const { on, set } = useVeg();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => set(!on)}
      className={cx('pressable inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[0.875rem] font-bold ring-inset', on ? 'bg-ready-tint text-veg ring-2 ring-veg' : 'bg-surface text-ink ring-1 ring-line-strong', className)}
    >
      <span aria-hidden className="grid h-4 w-4 place-items-center rounded-[3px] border-2 border-emerald-600 bg-white">
        <span className="h-2 w-2 rounded-full bg-emerald-600" />
      </span>
      {t('Veg only')}
      {on && <span aria-hidden>✓</span>}
    </button>
  );
}
