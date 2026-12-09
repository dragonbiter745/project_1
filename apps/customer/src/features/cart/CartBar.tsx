import { useEffect, useMemo, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { computeOrderTotals, formatPaise } from '@foodcourt/shared';
import { useNavHidden } from '@foodcourt/ui';
import { pluralize, prefersReducedMotion } from '../../lib/format';
import { CART_TARGET_ID } from '../menu/flyToCart';
import { jsonEqual, useLocal } from '../../lib/store';
import { useUi } from '../ui/uiStore';
import { selectCartCount, useCart } from './cartStore';

export function CartBar() {
  const navHidden = useNavHidden();
  const searching = useUi((s) => s.open.search);
  const count = useCart(selectCartCount);
  const items = useCart((s) => s.items);
  const config = useLocal((s) => s.config, jsonEqual);
  const show = useUi((s) => s.show);
  const total = useMemo(
    () => computeOrderTotals({ items: Object.values(items), config }).totalPaise,
    [items, config]
  );

  const buttonRef = useRef<HTMLButtonElement>(null);
  const previousCount = useRef(count);
  useEffect(() => {
    // A small bump confirms the add landed; skipped on first appearance (the slide-in covers that).
    if (count > previousCount.current && previousCount.current > 0 && !prefersReducedMotion()) {
      buttonRef.current?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.03)' }, { transform: 'scale(1)' }],
        { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
      );
    }
    previousCount.current = count;
  }, [count]);

  const visible = count > 0;
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  // "Taamara · ready in ~10 min": the shop in the cart (or how many shops, if more than one).
  const shopLine = useMemo(() => {
    const ids = [...new Set(Object.values(items).map((l) => l.vendorId))];
    const first = vendors.find((v) => v.id === ids[0]);
    if (!first) return '';
    return ids.length > 1 ? `${ids.length} shops` : `${first.name} · ready in ~${first.defaultPrepMin} min`;
  }, [items, vendors]);

  return (
    <div className={`pointer-events-none fixed inset-x-0 z-float px-3 transition-[bottom] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] md:bottom-4 lg:hidden ${searching ? 'bottom-[calc(92px+env(safe-area-inset-bottom))]' : navHidden ? 'bottom-[calc(14px+env(safe-area-inset-bottom))]' : 'bottom-[calc(88px+env(safe-area-inset-bottom))]'}`}>
      <div data-visible={visible} inert={!visible} className="float-bar pointer-events-auto mx-auto max-w-md data-[visible=false]:opacity-0">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => show('cart')}
          className="cart-bar pressable flex h-[60px] w-full items-center justify-between rounded-[18px] pl-4 pr-2 text-left"
        >
          <span id={CART_TARGET_ID} className="min-w-0">
            <span className="block text-[15px] font-bold leading-tight text-white">
              <span key={`n${count}`} className="tick inline-block">
                {pluralize(count, 'item')}
              </span>{' '}
              ·{' '}
              <span key={`t${total}`} className="tick inline-block tabular-nums">
                {formatPaise(total)}
              </span>
            </span>
            <span className="block truncate text-xs text-[#CDBFB5]">{shopLine}</span>
          </span>
          <span className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 font-extrabold text-ink">
            View cart <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
          </span>
        </button>
      </div>
    </div>
  );
}
