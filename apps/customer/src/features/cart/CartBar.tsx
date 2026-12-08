import { useEffect, useMemo, useRef } from 'react';
import { ShoppingBag } from 'lucide-react';
import { computeOrderTotals, formatPaise } from '@foodcourt/shared';
import { cleanLabel, pluralize, prefersReducedMotion } from '../../lib/format';
import { CART_TARGET_ID } from '../menu/flyToCart';
import { tonesFor } from '../menu/tones';
import { jsonEqual, useLocal } from '../../lib/store';
import { useUi } from '../ui/uiStore';
import { selectCartCount, useCart } from './cartStore';

export function CartBar() {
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
  const menus = useLocal((s) => s.menus);
  // One dot per section colour in the cart, so the bar shows what kind of food is in it.
  const dots = useMemo(() => {
    const seen: string[] = [];
    for (const line of Object.values(items)) {
      const cats = menus[line.vendorId]?.categories ?? [];
      const index = cats.findIndex((c) => c.items.some((i) => i.id === line.itemId));
      if (index < 0) continue;
      const colour = tonesFor(cats.map((c) => cleanLabel(c.name)))[index]!.c;
      if (!seen.includes(colour)) seen.push(colour);
      if (seen.length === 4) break;
    }
    return seen;
  }, [items, menus]);

  return (
    <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-float px-3">
      <div data-visible={visible} inert={!visible} className="float-bar pointer-events-auto mx-auto max-w-md">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => show('cart')}
          className="cart-bar pressable flex h-16 w-full items-center gap-3 rounded-[22px] pl-2.5 pr-2.5 text-left text-on-accent"
        >
          <span id={CART_TARGET_ID} className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-[rgb(var(--accent))]">
            <ShoppingBag className="h-5 w-5" strokeWidth={2.25} />
            <span className="cart-count absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center overflow-hidden rounded-full px-1 text-xs font-extrabold tabular-nums">
              <span key={count} className="tick inline-block">
                {count}
              </span>
            </span>
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-2.5 text-base font-bold">
            View order
            <span className="flex pl-1" aria-hidden>
              {dots.map((c) => (
                <i key={c} className="-ml-1.5 h-3.5 w-3.5 rounded-full ring-2 ring-[rgb(var(--accent))]" style={{ background: c }} />
              ))}
            </span>
          </span>
          <span className="overflow-hidden rounded-[14px] bg-white/20 px-3 py-2 text-lg font-extrabold tabular-nums">
            <span key={total} className="tick inline-block">
              {formatPaise(total)}
            </span>
          </span>
          <span className="sr-only">{pluralize(count, 'item')}</span>
        </button>
      </div>
    </div>
  );
}
