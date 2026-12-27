import { useEffect, useRef, type ReactNode } from 'react';
import { haptic } from '@foodcourt/ui';
import { useNav, type Page } from './navStore';

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Where a swipe goes. Swiping right goes back, or to the tab on the left; swiping left goes to the next tab.
 * Home sits left of Shops, and a section page goes back to its shop.
 */
function neighbours(page: Page): { prev?: Page; next?: Page } {
  if (page.name === 'home') return { next: { name: 'shop' } };
  if (page.name === 'category') return { prev: { name: 'shop', vendorId: page.vendorId } };
  return { prev: { name: 'home' } };
}

/** The row of chips or cards the touch began in, if it scrolls sideways. */
function sideScroller(target: EventTarget | null, root: HTMLElement): HTMLElement | null {
  let el = target as HTMLElement | null;
  while (el && el !== root) {
    if (el.scrollWidth > el.clientWidth + 2) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return el;
    }
    el = el.parentElement;
  }
  return null;
}

/** A row keeps the swipe while it can still move that way; at its end the swipe passes to the page. */
const rowCanMove = (row: HTMLElement, dx: number) => (dx > 0 ? row.scrollLeft > 1 : row.scrollLeft < row.scrollWidth - row.clientWidth - 1);

/**
 * Swipe sideways anywhere on a phone page: the page follows your finger, then slides away and the next one slides in.
 * Let go early and it springs back. Rows that scroll sideways keep their own swipe, and so does the phone's edge-back.
 */
export function SwipeNav({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const phone = window.matchMedia('(max-width: 767px)');
    let g: { x: number; y: number; t: number; mode: 'pending' | 'drag' | 'ignore'; dx: number; row: HTMLElement | null } | null = null;

    const allowed = (dx: number) => {
      const n = neighbours(useNav.getState().page);
      return dx > 0 ? n.prev : n.next;
    };
    const clear = () => {
      root.style.transform = '';
      root.style.opacity = '';
      root.style.transition = '';
      document.documentElement.style.overflowX = '';
    };

    const start = (e: TouchEvent) => {
      g = null;
      if (!phone.matches || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      // The phone's own edge-back gesture owns the first few pixels.
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;
      g = { x: t.clientX, y: t.clientY, t: performance.now(), mode: 'pending', dx: 0, row: sideScroller(e.target, root) };
    };

    const move = (e: TouchEvent) => {
      if (!g || g.mode === 'ignore') return;
      const t = e.touches[0]!;
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (g.mode === 'pending') {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          g.mode = 'ignore';
          return;
        }
        // Clearly sideways only: a thumb scrolling down drifts, and must not change the page.
        if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 2.5) {
          if (g.row && rowCanMove(g.row, dx)) {
            g.mode = 'ignore';
            return;
          }
          g.mode = 'drag';
          document.documentElement.style.overflowX = 'clip';
        } else return;
      }
      g.dx = dx;
      if (reduced()) return;
      // No page that way: the page only gives a little, like a rubber band.
      const shown = allowed(dx) ? dx : dx * 0.16;
      root.style.transition = 'none';
      root.style.transform = `translateX(${shown}px)`;
      root.style.opacity = String(1 - Math.min(Math.abs(shown) / 700, 0.3));
    };

    const end = () => {
      if (!g) return;
      const { mode, dx, t } = g;
      g = null;
      if (mode !== 'drag') return;
      const speed = Math.abs(dx) / Math.max(1, performance.now() - t);
      const target = allowed(dx);
      if (!target || Math.abs(dx) < 72 || (Math.abs(dx) < window.innerWidth * 0.35 && speed < 0.6)) {
        // Spring back.
        if (reduced()) return clear();
        root.style.transition = `transform 360ms ${EASE}, opacity 360ms ${EASE}`;
        root.style.transform = '';
        root.style.opacity = '';
        window.setTimeout(clear, 380);
        return;
      }
      const sign = dx > 0 ? 1 : -1;
      const arrive = () => {
        clear();
        useNav.getState().go(target);
        haptic(8);
        if (!reduced()) root.animate([{ transform: `translateX(${-sign * 56}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: EASE });
      };
      if (reduced()) return arrive();
      const leave = root.animate([{ transform: root.style.transform || 'none', opacity: Number(root.style.opacity) || 1 }, { transform: `translateX(${sign * window.innerWidth * 0.55}px)`, opacity: 0 }], { duration: 170, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      leave.onfinish = () => {
        leave.cancel();
        arrive();
      };
    };

    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: true });
    root.addEventListener('touchend', end, { passive: true });
    root.addEventListener('touchcancel', end, { passive: true });
    return () => {
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', end);
      clear();
    };
  }, []);

  return (
    <div ref={ref} data-swipe-root className="min-h-[100dvh]">
      {children}
    </div>
  );
}
