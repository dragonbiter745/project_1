import { useEffect, useMemo, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { computeOrderTotals, formatPaise } from '@foodcourt/shared';
import { useNavHidden } from '@foodcourt/ui';
import { prefersReducedMotion } from '../../lib/format';
import { count, t } from '../../lib/i18n';
import { CART_TARGET_ID } from '../menu/flyToCart';
import { jsonEqual, useLocal } from '../../lib/store';
import { useUi } from '../ui/uiStore';
import { selectCartCount, useCart } from './cartStore';

export function CartBar() {
  const navHidden = useNavHidden();
  const searching = useUi((s) => s.open.search);
  const dishes = useCart(selectCartCount);
  const items = useCart((s) => s.items);
  const config = useLocal((s) => s.config, jsonEqual);
  const show = useUi((s) => s.show);
  const total = useMemo(
    () => computeOrderTotals({ items: Object.values(items), config }).totalPaise,
    [items, config]
  );

  const buttonRef = useRef<HTMLButtonElement>(null);
  const previousCount = useRef(dishes);
  useEffect(() => {
    // A small bump confirms the add landed; skipped on first appearance (the slide-in covers that).
    if (dishes > previousCount.current && previousCount.current > 0 && !prefersReducedMotion()) {
      buttonRef.current?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.03)' }, { transform: 'scale(1)' }],
        { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
      );
    }
    previousCount.current = dishes;
  }, [dishes]);

  const visible = dishes > 0;
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  // "Taamara · ready in ~10 min": the shop in the cart (or how many shops, if more than one).
  const shopLine = useMemo(() => {
    const ids = [...new Set(Object.values(items).map((l) => l.vendorId))];
    const first = vendors.find((v) => v.id === ids[0]);
    if (!first) return '';
    return ids.length > 1 ? t('{n} shops, one payment', { n: ids.length }) : `${first.name} · ${t('about {n} min', { n: first.defaultPrepMin })}`;
  }, [items, vendors]);

  return (
    <div className={`pointer-events-none fixed inset-x-0 z-float px-3 transition-[bottom] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] md:bottom-4 lg:hidden ${searching ? 'bottom-[calc(92px+env(safe-area-inset-bottom))]' : navHidden ? 'bottom-[calc(74px+env(safe-area-inset-bottom))]' : 'bottom-[calc(88px+env(safe-area-inset-bottom))]'}`}>
      <div data-visible={visible} inert={!visible} className="float-bar pointer-events-auto mx-auto max-w-md data-[visible=false]:opacity-0">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => show('cart')}
          className="cart-bar pressable flex min-h-[60px] w-full flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[18px] py-2 pl-4 pr-2 text-left"
        >
          <span id={CART_TARGET_ID} className="min-w-[8rem] flex-1">
            <span className="block text-[0.9375rem] font-bold leading-tight text-white">
              <span key={`n${dishes}`} className="tick inline-block">
                {count(dishes, 'item', 'items')}
              </span>{' '}
              ·{' '}
              <span key={`t${total}`} className="tick inline-block tabular-nums">
                {formatPaise(total)}
              </span>
            </span>
            <span className="block truncate text-[0.8125rem] text-[#E3D8CF]">{shopLine}</span>
          </span>
          <span className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl big:flex-1 big:justify-center bg-accent px-4 font-extrabold text-ink">
            {t('View cart')}{' '}<ArrowRight className="h-4 w-4" strokeWidth={2.6} />
          </span>
        </button>
      </div>
    </div>
  );
}
