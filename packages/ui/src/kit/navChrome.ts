import { useEffect, useSyncExternalStore } from 'react';

// Whether the floating tab bar is tucked away. One shared flag, so things that sit above the bar (the cart bar)
// can drop down into the space when it hides and rise again when it returns.
let hidden = false;
const listeners = new Set<() => void>();

export function setNavHidden(next: boolean): void {
  if (hidden === next) return;
  hidden = next;
  for (const fn of listeners) fn();
}

export function useNavHidden(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => hidden,
    () => false
  );
}

/** A light tap on the phone, where the browser allows it (Android; iOS Safari ignores it). */
export function haptic(ms = 8): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // no vibration motor: nothing to do
  }
}

/**
 * Hides the bar while the page scrolls down and shows it again on any scroll up, or near the top.
 * Small wobbles are ignored so a thumb resting on the screen does not flicker it.
 */
export function useHideOnScroll(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      setNavHidden(false);
      return;
    }
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        const delta = y - last;
        const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 8;
        if (y < 80 || delta < -10 || nearBottom) setNavHidden(false);
        else if (delta > 14) setNavHidden(true);
        if (Math.abs(delta) > 6) last = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      setNavHidden(false);
    };
  }, [enabled]);
}
