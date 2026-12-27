import { useId, useRef, useState } from 'react';
import { POLICY_VERSION } from '@foodcourt/shared';
import { cx } from '@foodcourt/ui';
import { t } from '../../lib/i18n';
import { LegalLink } from '../ui/LegalLinks';

/** What the server records when the box is ticked (accountAction SYNC). */
export const ACCEPT = { version: POLICY_VERSION } as const;
export type Acceptance = typeof ACCEPT;

/**
 * Consent to make an account: never pre-ticked, given by a clear action (DPDP s.6).
 * `ensure()` is called by every sign-in button before anything happens.
 */
export function useConsent() {
  const [agreed, setAgreedState] = useState(false);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const setAgreed = (on: boolean) => {
    setAgreedState(on);
    if (on) setError(false);
  };
  const ensure = (): boolean => {
    if (agreed) return true;
    setError(true);
    ref.current?.focus();
    return false;
  };
  return { agreed, setAgreed, error, ref, ensure };
}

export type Consent = ReturnType<typeof useConsent>;

export function ConsentCheck({ consent, className }: { consent: Consent; className?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          ref={consent.ref}
          id={id}
          type="checkbox"
          checked={consent.agreed}
          onChange={(e) => consent.setAgreed(e.target.checked)}
          aria-invalid={consent.error || undefined}
          aria-describedby={consent.error ? errorId : undefined}
          className={cx('mt-0.5 h-6 w-6 shrink-0 cursor-pointer rounded accent-[rgb(var(--ink))]', consent.error && 'outline outline-2 outline-offset-2 outline-danger')}
        />
        <label htmlFor={id} className="cursor-pointer py-0.5 text-sm leading-relaxed text-ink-2">
          {t('I agree to the')} <LegalLink page="terms" /> {t('and')} <LegalLink page="privacy" />.
        </label>
      </div>
      {consent.error && (
        <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-danger">
          {t('Tick the box to continue, or order as a guest without an account.')}
        </p>
      )}
    </div>
  );
}
