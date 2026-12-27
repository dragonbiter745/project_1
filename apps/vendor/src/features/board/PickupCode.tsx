import type { SubOrder } from '@foodcourt/shared';
import { cx } from '@foodcourt/ui';

/** Who the order is for. A walk-in with no name typed is just "Counter order". */
export const customerOf = (sub: Pick<SubOrder, 'source' | 'customerDisplay'>) =>
  sub.source === 'counter' ? (sub.customerDisplay && sub.customerDisplay !== 'Counter' ? sub.customerDisplay : 'Counter order') : sub.customerDisplay;

/** The four digits the customer says at the counter, big enough to read across a kitchen. Older tickets have none. */
export function PickupCode({ code, size = 'md', className }: { code?: string; size?: 'md' | 'lg'; className?: string }) {
  if (!code) return null;
  return (
    <span className={cx('inline-flex items-baseline gap-2 rounded-[10px] bg-ink px-3 py-1.5 text-white', className)} aria-label={`Pickup code ${code.split('').join(' ')}`}>
      <span className="text-[0.75rem] font-bold uppercase tracking-wider opacity-80">Code</span>
      <span className={cx('font-mono font-extrabold leading-none tracking-[0.12em]', size === 'lg' ? 'text-[2.125rem]' : 'text-[1.375rem]')}>{code}</span>
    </span>
  );
}
