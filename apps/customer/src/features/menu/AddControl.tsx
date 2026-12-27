import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatPaise, type MenuItem } from '@foodcourt/shared';
import { announce } from '../../lib/announce';
import { cx, prefersReducedMotion } from '../../lib/format';
import { t } from '../../lib/i18n';
import type { ShopState } from '../../lib/shop';
import { qtyOf, selectCartCount, useCart } from '../cart/cartStore';
import { buzz, flyToCart } from './flyToCart';

interface AddControlProps {
  item: MenuItem;
  vendorId: string;
  state: ShopState;
  soldOut: boolean;
  /** The colour of the dot that flies to the cart. */
  colour?: string;
  className?: string;
}

/** Why a dish cannot be added right now, or null when it can. */
export const whyNot = (state: ShopState, soldOut: boolean): string | null => (soldOut ? t('Sold out today') : state === 'closed' ? t('Closed now') : state === 'paused' ? t('Not taking orders') : null);

/** What a screen reader hears on a dish: name, price, veg or not, which shop, and whether it can be ordered. */
export const dishLabel = (item: MenuItem, blocked: string | null, shop?: string): string =>
  [item.name, formatPaise(item.pricePaise), item.veg ? t('Veg') : t('Non-veg'), shop, blocked].filter(Boolean).join(', ') + `. ${t('Open for details')}`;

/** Add, then minus, number and plus in the same place. The one control for this, used on every dish in the app. */
export function AddControl({ item, vendorId, state, soldOut, colour = '#FF6B1A', className }: AddControlProps) {
  const qty = useCart(qtyOf(item.id));
  const inCart = qty > 0;
  const blocked = whyNot(state, soldOut);
  const addRef = useRef<HTMLButtonElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const qtyRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(qty);
  // The stepper mounts on first add (then stays for the crossfade), keeping hidden nodes out of a full menu.
  const [mounted, setMounted] = useState(inCart);
  if (inCart && !mounted) setMounted(true);

  // The number rolls up on more and down on fewer. Focus follows from Add to plus, and back, instead of being dropped.
  useEffect(() => {
    const before = shown.current;
    shown.current = qty;
    if (qty === before) return;
    if (qty > 0 && before > 0 && !prefersReducedMotion()) {
      qtyRef.current?.animate([{ transform: `translateY(${qty > before ? 70 : -70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
  }, [qty]);
  const moveFocus = (to: React.RefObject<HTMLButtonElement | null>) => requestAnimationFrame(() => to.current?.focus({ preventScroll: true }));

  const more = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const s = useCart.getState();
    const first = Object.keys(s.items).length === 0;
    s.add(item, vendorId);
    buzz();
    flyToCart(e.currentTarget.getBoundingClientRect(), colour, first);
    announce(t('{dish}: {n} in your cart. {total} in all.', { dish: item.name, n: qty + 1, total: selectCartCount(useCart.getState()) }));
    if (!inCart) moveFocus(plusRef);
  };
  const fewer = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    useCart.getState().decrement(item.id);
    announce(qty > 1 ? t('{dish}: {n} in your cart. {total} in all.', { dish: item.name, n: qty - 1, total: selectCartCount(useCart.getState()) }) : t('{dish} taken out of your cart.', { dish: item.name }));
    if (qty === 1) moveFocus(addRef);
  };

  // Already in the cart but no longer for sale: it can still be taken out here.
  if (blocked && !inCart) {
    return <span className={cx('grid min-h-11 place-items-center rounded-[12px] bg-surface-2 px-2 text-center text-[0.8125rem] font-bold leading-tight text-ink-2', className)}>{blocked}</span>;
  }
  return (
    <div className={cx('relative h-11', className)} onClick={(e) => e.stopPropagation()}>
      <button ref={addRef} type="button" className="dish-add-btn pressable absolute inset-0" data-active={!inCart} inert={inCart} onClick={more} aria-label={t('Add {dish}', { dish: item.name })}>
        {t('Add')}
      </button>
      {mounted && (
        <div className="dish-stepper absolute inset-0" data-active={inCart} inert={!inCart} role="group" aria-label={item.name}>
          <button type="button" className="pressable grid h-11 place-items-center" onClick={fewer} aria-label={t('One less {dish}', { dish: item.name })}>
            <Minus className="h-4 w-4" strokeWidth={2.75} aria-hidden />
          </button>
          <span className="overflow-hidden text-center">
            <span ref={qtyRef} className="block tabular-nums">
              {Math.max(qty, 1)}
            </span>
          </span>
          <button ref={plusRef} type="button" disabled={Boolean(blocked)} className="pressable grid h-11 place-items-center disabled:opacity-40" onClick={more} aria-label={t('One more {dish}', { dish: item.name })}>
            <Plus className="h-4 w-4" strokeWidth={2.75} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
