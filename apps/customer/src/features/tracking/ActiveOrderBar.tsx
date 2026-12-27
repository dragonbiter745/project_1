import { CheckCircle2, ChefHat, CircleAlert } from 'lucide-react';
import { useNavHidden } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { t } from '../../lib/i18n';
import { selectCartCount, useCart } from '../cart/cartStore';
import { useUi } from '../ui/uiStore';
import { isClosedWithRefund, shortStatus, useActiveOrder } from './useActiveOrder';

export function ActiveOrderBar() {
  const { orderId, order, subOrders } = useActiveOrder();
  const trackingOpen = useUi((s) => s.open.tracking);
  const show = useUi((s) => s.show);
  const cartHasItems = useCart(selectCartCount) > 0;
  const navHidden = useNavHidden();

  const visible = Boolean(orderId) && !trackingOpen;
  const ready = subOrders.filter((s) => s.status === 'READY');
  const allClosed = subOrders.length > 0 && subOrders.every((s) => isClosedWithRefund(s.status));
  const allDone = subOrders.length > 0 && subOrders.every((s) => s.status === 'COLLECTED' || isClosedWithRefund(s.status));
  const title = ready.length
    ? t('{shop}: ready to collect', { shop: ready[0]!.vendorName ?? '' })
    : allClosed
      ? t('Order not coming. See why')
      : allDone
        ? t('Order collected')
        : subOrders.length
          ? t('Your order is on its way')
          : order?.lateRefund
            ? t('Your money is coming back')
            : t('Checking your payment');
  // What needs the diner comes first, so it is never the part that gets cut off.
  const rank = (s: (typeof subOrders)[number]) => (s.status === 'READY' ? 0 : isClosedWithRefund(s.status) ? 1 : s.status === 'COLLECTED' ? 3 : 2);
  const summary = [...subOrders].sort((a, b) => rank(a) - rank(b)).map((s) => `${s.token} ${shortStatus(s.status)}`).join(' · ');

  return (
    // On a phone it sits above the main menu, never over it: the same spot the cart bar uses.
    <div className={cx('pointer-events-none fixed inset-x-0 z-float px-3 transition-[bottom] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] md:bottom-4', navHidden ? 'bottom-[calc(74px+env(safe-area-inset-bottom))]' : 'bottom-[calc(88px+env(safe-area-inset-bottom))]')}>
      {/* Sits above the cart bar when both are showing. Only a showing bar is lifted: lifting a hidden one pulls it back on screen. */}
      <div className="transition-transform duration-300 ease-out lg:!transform-none" style={{ transform: cartHasItems && visible ? 'translateY(-4.4rem)' : undefined }}>
        <div data-visible={visible} inert={!visible} className="float-bar pointer-events-auto mx-auto max-w-md data-[visible=false]:opacity-0">
          <button type="button" onClick={() => show('tracking')} className={cx('pressable flex min-h-14 w-full items-center gap-3 rounded-[28px] py-1.5 pl-2.5 pr-1.5 text-left shadow-float ring-1 ring-inset', ready.length ? 'bg-ready-tint ring-ready/40' : 'bg-surface ring-line')}>
            <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-full', ready.length ? 'bg-ready text-white' : allClosed ? 'bg-danger-tint text-danger' : 'bg-accent-tint text-accent-ink')}>
              {ready.length ? <CheckCircle2 className="h-5 w-5" strokeWidth={2} aria-hidden /> : allClosed ? <CircleAlert className="h-5 w-5" strokeWidth={2} aria-hidden /> : <ChefHat className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.9375rem] font-bold leading-tight text-ink">{title}</span>
              {summary && <span className="line-clamp-2 text-[0.8125rem] text-ink-2">{summary}</span>}
            </span>
            <span className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white">{t('Open')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
