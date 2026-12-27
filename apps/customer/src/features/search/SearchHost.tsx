import { Suspense, lazy, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useUi } from '../ui/uiStore';

// The search screen is its own chunk, fetched in the background once the page is up, so the first screen stays small
// and it is ready long before anyone taps (iOS only raises the keyboard when the field exists inside the tap).
const loadOverlay = () => import('./SearchOverlay').then((m) => ({ default: m.SearchOverlay }));
const SearchOverlay = lazy(loadOverlay);
let started = false;
export function preloadSearch(): void {
  if (started) return;
  started = true;
  void loadOverlay();
}

/** What the field starts with, for shortcuts like "under ₹50". */
let startWith = '';
const takeStart = () => startWith;

const inputRef = { current: null as HTMLInputElement | null };

/** Opens search from anywhere. The overlay renders first so the input takes focus inside the tap (iOS needs that). */
export function openSearch(query = ''): void {
  startWith = query;
  preloadSearch();
  flushSync(() => useUi.getState().show('search'));
  // A ready-made search is for reading: no keyboard over the results.
  if (!query) inputRef.current?.focus({ preventScroll: true });
}

/** One search overlay for the whole app. */
export function SearchHost() {
  const open = useUi((s) => s.open.search);
  const hide = useUi((s) => s.hide);
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1500));
    const id = idle(preloadSearch);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(id as number) : window.clearTimeout(id as number));
  }, []);
  if (!wanted) return null;
  return (
    <Suspense fallback={null}>
      <SearchOverlay
        open={open}
        onClose={() => hide('search')}
        inputRef={inputRef}
        start={takeStart}
      />
    </Suspense>
  );
}
