import { prefersReducedMotion } from '../../lib/format';

/** The cart bar's bag icon carries this id; a dot flies there whenever a dish is added. */
export const CART_TARGET_ID = 'cart-target';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/**
 * A dot in the dish's section colour arcs from the Add button into the cart. Two nested elements make the
 * arc: the outer moves sideways at a constant speed, the inner rises then falls, like a thrown ball. If
 * the bar is still sliding up (first item), the flight waits for it so the dot lands where the bar ends.
 */
export function flyToCart(from: DOMRect, color: string, firstItem: boolean): void {
  if (prefersReducedMotion() || typeof document === 'undefined') return;
  const launch = () => {
    const target = document.getElementById(CART_TARGET_ID);
    if (!target) return;
    const to = target.getBoundingClientRect();
    const x0 = from.left + from.width / 2;
    const y0 = from.top + from.height / 2;
    const dx = to.left + to.width / 2 - x0;
    const dy = to.top + to.height / 2 - y0;

    const outer = document.createElement('div');
    outer.className = 'fly-dot';
    outer.style.left = `${x0}px`;
    outer.style.top = `${y0}px`;
    const inner = document.createElement('i');
    inner.style.background = color;
    outer.appendChild(inner);
    document.body.appendChild(outer);

    const duration = 560;
    outer.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { duration, easing: 'linear', fill: 'forwards' });
    const peak = Math.min(-70, dy * 0.25 - 70);
    inner.animate(
      [
        { transform: 'translateY(0) scale(1)' },
        { transform: `translateY(${peak}px) scale(1.15)`, offset: 0.35 },
        { transform: `translateY(${dy}px) scale(0.5)` },
      ],
      { duration, easing: 'cubic-bezier(0.33, 0, 0.67, 1)', fill: 'forwards' }
    ).onfinish = () => {
      outer.remove();
      target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22) rotate(-8deg)' }, { transform: 'scale(1)' }], { duration: 320, easing: EASE_OUT });
    };
  };
  if (firstItem) setTimeout(launch, 380);
  else launch();
}

/** A short tap on phones that support it. */
export function buzz(): void {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* not supported */
  }
}
