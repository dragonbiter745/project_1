import { useEffect, useState } from 'react';

/** 'refused': the browser or battery saver said no, so the screen will dim and sleep on its own. */
export type WakeState = 'off' | 'held' | 'refused' | 'unsupported';

// Keeps the screen on while food is on its way (PRD FR-C6). Browsers drop the lock when
// the tab is hidden, so it is re-requested on return.
export function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>('off');
  useEffect(() => {
    if (!active) return setState('off');
    if (!('wakeLock' in navigator)) return setState('unsupported');
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) void sentinel.release();
        else setState('held');
      } catch {
        if (!cancelled && document.visibilityState === 'visible') setState('refused');
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release();
    };
  }, [active]);
  return state;
}
