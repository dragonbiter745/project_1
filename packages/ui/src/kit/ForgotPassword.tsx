import { useState } from 'react';

/** "Forgot password?" under a staff sign-in form: emails a link to the address already typed. */
export function ForgotPassword({ email, onSend, help }: { email: string; onSend: (email: string) => Promise<void>; /** Who can help when the email never comes. */ help: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const send = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Type your email above first.');
    setError('');
    setState('busy');
    try {
      await onSend(email);
      setState('sent');
    } catch (err) {
      setError((err as Error).message);
      setState('idle');
    }
  };
  return (
    <div className="mt-3 text-[0.875rem] leading-relaxed text-ink-2">
      {state === 'sent' ? (
        <p role="status" className="rounded-[12px] bg-ready-tint px-4 py-3 font-semibold text-ready">
          If {email.trim()} has a login here, a link to choose a new password is on its way. Check spam too. {help}
        </p>
      ) : (
        <button type="button" onClick={() => void send()} disabled={state === 'busy'} className="pressable min-h-11 font-bold text-accent-ink underline underline-offset-4 disabled:opacity-60">
          {state === 'busy' ? 'Sending…' : 'Forgot your password?'}
        </button>
      )}
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
