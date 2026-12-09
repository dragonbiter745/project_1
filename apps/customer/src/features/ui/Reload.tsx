import { useEffect, useState } from 'react';
import { jsonEqual, useLocal } from '../../lib/store';

/**
 * "Heating the tawa…", like the canvas (14): shown on a reload or first open, only if the shop list takes more than
 * 0.3 s, and never for more than 8 s (a court with no shop open must still show its page). The cart is kept meanwhile.
 */
export function ReloadGate() {
  const loaded = useLocal((s) => s.vendors.length > 0, jsonEqual);
  const [wait, setWait] = useState<'idle' | 'show' | 'done'>('idle');

  useEffect(() => {
    if (loaded) return;
    const show = setTimeout(() => setWait((w) => (w === 'idle' ? 'show' : w)), 300);
    const stop = setTimeout(() => setWait('done'), 8000);
    return () => {
      clearTimeout(show);
      clearTimeout(stop);
    };
  }, [loaded]);

  if (loaded || wait !== 'show') return null;
  return (
    <div role="status" aria-live="polite" aria-label="Loading Qrave" className="fixed inset-0 z-spotlight flex flex-col items-center justify-center bg-[rgb(var(--plum))] px-6 text-center">
      <svg viewBox="0 0 220 240" className="h-[220px] w-[200px]" aria-hidden>
        <g className="spinner" style={{ transformOrigin: '110px 130px', animationDuration: '2.4s' }}>
          <circle cx="110" cy="130" r="82" fill="none" stroke="#FF6B1A" strokeWidth="14" strokeLinecap="round" strokeDasharray="420 96" transform="rotate(-100 110 130)" />
        </g>
        <circle cx="110" cy="130" r="64" fill="#2A1A24" />
        <path d="M110 130 m0 0 a6 6 0 1 1 12 0 a14 14 0 1 1 -28 0 a22 22 0 1 1 44 0 a30 30 0 1 1 -60 0 a38 38 0 1 1 76 0 a46 46 0 1 1 -92 0" fill="none" stroke="#F4D9A6" strokeWidth="5" strokeLinecap="round" />
        <path d="M82 28c-6 8 6 12 0 20M138 28c-6 8 6 12 0 20" fill="none" stroke="#A89080" strokeWidth="4" strokeLinecap="round" opacity=".7" />
      </svg>
      <p className="mt-2 font-display text-[30px] font-extrabold tracking-tight text-[#FFF1E6]">Qrave</p>
      <p className="mt-2 text-[17px] font-bold text-[#FFD9B8]">Heating the tawa…</p>
      <div className="mt-5 h-1.5 w-36 overflow-hidden rounded-full bg-white/15">
        <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
      </div>
      <p className="absolute inset-x-8 bottom-10 text-[12.5px] leading-relaxed text-white/55">Shown on reload or first open, only if loading takes more than 0.3 s. Your cart is kept while it loads.</p>
    </div>
  );
}
