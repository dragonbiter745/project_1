import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll, unlockScroll, useBackDismiss } from '@foodcourt/ui';
import { t } from '../../lib/i18n';
import { tokenNumber } from './useActiveOrder';

export interface Spotlight {
  token: string;
  pickupCode?: string;
  vendorName?: string;
  displayName: string;
  ready: boolean;
}

// Full-screen token for showing staff across a crowded counter.
export function TokenSpotlight({ spot, onClose }: { spot: Spotlight | null; onClose: () => void }) {
  const open = spot !== null;
  const doneRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackDismiss(open, onClose);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    lockScroll();
    doneRef.current?.focus({ preventScroll: true });
    // Heard before the sheet underneath, so Escape closes only this, and Tab stays on its one button.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') onCloseRef.current();
      else doneRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      unlockScroll();
      window.removeEventListener('keydown', onKey, true);
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  if (!spot) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${spot.vendorName ?? ''}: ${t('Token {token}', { token: spot.token })}${spot.pickupCode ? `. ${t('Pickup code')} ${spot.pickupCode.split('').join(' ')}` : ''}`}
      onClick={onClose}
      className={`spotlight fixed inset-0 z-spotlight overflow-y-auto px-6 text-center text-white ${spot.ready ? 'bg-[#1E7A46]' : 'bg-[rgb(var(--plum))]'}`}
    >
      <div className="flex min-h-full flex-col items-center justify-center pb-[max(24px,env(safe-area-inset-bottom))] pt-8">
        <p className="text-[1.25rem] font-extrabold">{spot.vendorName}</p>
        <p className="mt-1 text-[1.0625rem] font-bold">{spot.ready ? t('Ready to collect') : t('Not ready yet')}</p>
        <p className="mt-3 font-display text-[clamp(110px,44vw,190px)] font-extrabold leading-[0.9] tracking-tight" aria-hidden>
          {tokenNumber(spot.token)}
        </p>
        <p className="mt-2 font-mono text-[1.25rem] font-bold tracking-wider">{spot.token}</p>
        {spot.pickupCode && (
          <p className="mt-6 rounded-[18px] bg-white px-6 py-3 font-mono text-[2.75rem] font-extrabold leading-none tracking-[0.12em] text-ink">
            <span className="mb-1 block font-sans text-[0.875rem] font-bold tracking-normal text-ink-2">{t('Pickup code')}</span>
            {spot.pickupCode}
          </p>
        )}
        {spot.displayName && <p className="mt-5 text-[1.0625rem]">{spot.displayName}</p>}
        <button ref={doneRef} type="button" onClick={onClose} className="pressable mt-8 min-h-14 w-full max-w-md rounded-[16px] bg-white text-[1.0625rem] font-extrabold text-ink">
          {t('Close')}
        </button>
      </div>
    </div>,
    document.body
  );
}
