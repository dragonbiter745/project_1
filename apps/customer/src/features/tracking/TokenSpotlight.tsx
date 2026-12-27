import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { formatDailyCustomerNo, placeName } from '@foodcourt/shared';
import { lockScroll, unlockScroll, useBackDismiss } from '@foodcourt/ui';

export interface Spotlight {
  token: string;
  pickupCode?: string;
  vendorName?: string;
  displayName: string;
  dailyNo: number;
  tableLabel: string;
  ready: boolean;
}

// Full-screen token for showing staff across a crowded counter.
export function TokenSpotlight({ spot, onClose }: { spot: Spotlight | null; onClose: () => void }) {
  const open = spot !== null;
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackDismiss(open, onClose);

  useEffect(() => {
    if (!open) return;
    lockScroll();
    dialogRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlockScroll();
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!spot) return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Token ${spot.token}`}
      tabIndex={-1}
      onClick={onClose}
      className={`spotlight fixed inset-0 z-spotlight flex flex-col items-center justify-center px-6 text-center outline-none ${spot.ready ? 'bg-[#1E9A55] text-white' : 'bg-[rgb(var(--plum))] text-white'}`}
    >
      <p className="text-[15px] font-extrabold uppercase tracking-[0.18em]">{spot.ready ? 'Ready to collect' : 'Your token'}</p>
      <p className="mt-3 font-display text-[clamp(120px,48vw,200px)] font-extrabold leading-[0.9] tracking-tight" aria-hidden>
        {String(Number.parseInt(spot.token.split('-').pop() ?? '', 10) || spot.token)}
      </p>
      {spot.pickupCode && (
        <p className="mt-6 rounded-[18px] bg-white px-6 py-3 font-mono text-[44px] font-extrabold leading-none tracking-[0.12em] text-ink">
          <span className="mb-1 block font-sans text-[12px] uppercase tracking-[0.14em] text-ink-2">Pickup code</span>
          {spot.pickupCode}
        </p>
      )}
      <p className="mt-6 text-[18px] opacity-90">{spot.vendorName} counter · show this screen</p>
      <p className="mt-2 text-[14px] opacity-70">
        {spot.displayName} · {formatDailyCustomerNo(spot.dailyNo)} · {placeName(spot)}
      </p>
      <div className="absolute inset-x-0 bottom-0 px-6 pb-[max(24px,env(safe-area-inset-bottom))]">
        <button type="button" onClick={onClose} className="pressable mx-auto block h-14 w-full max-w-md rounded-[16px] bg-white text-[17px] font-extrabold text-ink">
          Done
        </button>
      </div>
    </div>,
    document.body
  );
}
