import { CheckCircle2, ChefHat } from 'lucide-react';
import { useNavHidden } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { selectCartCount, useCart } from '../cart/cartStore';
import { useUi } from '../ui/uiStore';
import { isClosedWithRefund, shortStatus, useActiveOrder } from './useActiveOrder';

export function ActiveOrderBar() {
  const { orderId, subOrders } = useActiveOrder();
  const trackingOpen = useUi((s) => s.open.tracking);
  const show = useUi((s) => s.show);
  const cartHasItems = useCart(selectCartCount) > 0;
  const navHidden = useNavHidden();

  const visible = Boolean(orderId) && !trackingOpen;
  const anyReady = subOrders.some((s) => s.status === 'READY');
  const allClosed = subOrders.length > 0 && subOrders.every((s) => isClosedWithRefund(s.status));
  const title = anyReady ? 'Ready at the counter' : allClosed ? 'Order not going ahead' : subOrders.length ? 'Order in progress' : 'Confirming payment';
  const summary = subOrders.map((s) => `${s.token} ${shortStatus(s.status)}`).join(' · ');

  return (
    // On a phone it sits above the main menu, never over it: the same spot the cart bar uses.
    <div className={cx('pointer-events-none fixed inset-x-0 z-float px-3 transition-[bottom] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] md:bottom-4', navHidden ? 'bottom-[calc(74px+env(safe-area-inset-bottom))]' : 'bottom-[calc(88px+env(safe-area-inset-bottom))]')}>
      {/* Sits above the cart bar when both are showing. Only a showing bar is lifted: lifting a hidden one pulls it back on screen. */}
      <div
        className="transition-transform duration-300 ease-out"
        style={{ transform: cartHasItems && visible ? 'translateY(-68px)' : undefined }}
      >
        <div data-visible={visible} inert={!visible} className="float-bar pointer-events-auto mx-auto max-w-md data-[visible=false]:opacity-0">
          <button
            type="button"
            onClick={() => show('tracking')}
            className="pressable flex h-14 w-full items-center gap-3 rounded-full bg-surface pl-2.5 pr-1.5 text-left shadow-float ring-1 ring-inset ring-line"
          >
            <span
              className={cx(
                'grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors duration-300',
                anyReady ? 'bg-ready-tint text-ready' : 'bg-accent-tint text-accent-ink'
              )}
            >
              {anyReady ? (
                <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <ChefHat className="h-5 w-5" strokeWidth={1.75} />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{title}</span>
              {summary && <span className="block truncate font-mono text-xs text-ink-3">{summary}</span>}
            </span>
            <span className="inline-flex h-11 items-center rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink">
              Track
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
