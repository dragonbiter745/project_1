import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/** Everything open over the page, newest last: only the top one answers the keyboard, so layers never fight over focus. */
const layers: HTMLElement[] = [];

/**
 * What every sheet, full-screen page and overlay owes a keyboard or screen reader: focus moves in when it opens, Tab stays
 * inside, Escape closes only the top one, and focus goes back to where it was.
 */
export function useFocusLayer(open: boolean, ref: RefObject<HTMLElement | null>, onEscape: () => void, moveIn = true): void {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const self = ref.current;
    if (self) layers.push(self);
    if (moveIn) self?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (!self || layers[layers.length - 1] !== self) return;
      if (e.key === 'Escape') escape.current();
      if (e.key !== 'Tab') return;
      const inside = Array.from(self.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null && !el.closest('[inert]'));
      const first = inside[0];
      const last = inside[inside.length - 1];
      if (!first || !last) {
        e.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === self || !self.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !self.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const at = self ? layers.lastIndexOf(self) : -1;
      if (at !== -1) layers.splice(at, 1);
      before?.focus?.({ preventScroll: true });
    };
  }, [open, ref, moveIn]);
}
