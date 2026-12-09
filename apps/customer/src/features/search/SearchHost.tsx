import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useUi } from '../ui/uiStore';
import { SearchOverlay } from './SearchOverlay';

const inputRef = { current: null as HTMLInputElement | null };

/** Opens search from anywhere. The overlay renders first so the input takes focus inside the tap (iOS needs that). */
export function openSearch(): void {
  flushSync(() => useUi.getState().show('search'));
  inputRef.current?.focus({ preventScroll: true });
}

/** One search overlay for the whole app. */
export function SearchHost() {
  const open = useUi((s) => s.open.search);
  const hide = useUi((s) => s.hide);
  const [vegOnly, setVegOnly] = useState(false);
  return (
    <SearchOverlay
      open={open}
      onClose={() => hide('search')}
      inputRef={inputRef}
      vegOnly={vegOnly}
      onVegToggle={() => setVegOnly((v) => !v)}
    />
  );
}
