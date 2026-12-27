import { useState, type FormEvent } from 'react';
import { staffResetPassword, staffSignIn } from '@foodcourt/firebase-client/staff';
import { ForgotPassword, cx } from '@foodcourt/ui';

const FIELD = 'h-[54px] w-full rounded-[14px] bg-surface px-4 text-[1rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent';

/** Company console sign-in, like the canvas (12): a brand panel and one plain form, for the Qrave team only. */
export default function MasterLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    setError('');
    try {
      await staffSignIn(email, password);
    } catch (err) {
      setError((err as Error).message || 'Sign-in failed. Try again.');
      setBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-bg lg:grid lg:grid-cols-2">
      <section aria-hidden className="hidden flex-col justify-between bg-[linear-gradient(135deg,#FFE3C8_0%,#FFF6EC_38%,#F6F1EA_100%)] p-14 lg:flex">
        <img src="/qrave-wordmark.png" alt="" width="420" height="149" className="h-10 w-auto self-start select-none" draggable={false} />
        <div>
          <p className="font-display text-[3.25rem] font-extrabold leading-[1.04] tracking-tight text-ink">
            Every shop.
            <br />
            Every location.
            <br />
            One console.
          </p>
          <p className="mt-5 max-w-[36ch] text-[1.0625rem] leading-relaxed text-ink-2">For the Qrave team only. Shops and kitchens have their own sites and logins.</p>
        </div>
      </section>

      <section className="flex min-h-[100dvh] items-center justify-center px-6 py-10 lg:min-h-0 lg:border-l lg:border-line">
        <form onSubmit={(e) => void submit(e)} noValidate className="w-full max-w-[420px]">
          <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-9 w-auto select-none" draggable={false} />
          <p className="mt-1 text-[0.75rem] font-extrabold uppercase tracking-[0.14em] text-ink-3">Company console</p>
          <h1 className="mt-5 font-display text-[2.125rem] font-extrabold leading-tight tracking-tight text-ink">Sign in</h1>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">Qrave team only. Use your Qrave account.</p>

          <label htmlFor="master-email" className="mt-6 block text-[0.8438rem] font-bold text-ink-2">Email</label>
          <input id="master-email" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@qrave.in" className={cx(FIELD, 'mt-1.5')} />

          <label htmlFor="master-password" className="mt-4 block text-[0.8438rem] font-bold text-ink-2">Password</label>
          <div className="relative mt-1.5">
            <input id="master-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cx(FIELD, 'pr-20')} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="pressable absolute right-1.5 top-1/2 h-11 -translate-y-1/2 rounded-[10px] bg-[#F1E4D6] px-3.5 text-[0.8125rem] font-extrabold text-accent-ink">
              {show ? 'Hide' : 'Show'}
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-[12px] bg-danger-tint px-4 py-3 text-[0.875rem] font-semibold text-danger">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="pressable mt-5 inline-flex h-[56px] w-full items-center justify-center rounded-[14px] bg-accent text-[1rem] font-extrabold text-ink disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <ForgotPassword email={email} onSend={staffResetPassword} help="No email after a few minutes? Ask a founder to send you a new link." />
          <p className="mt-6 text-center text-[0.8438rem] text-ink-3">Shop owner or kitchen? Use your own site: shop admin or the kitchen app.</p>
        </form>
      </section>
    </main>
  );
}
