import { useState, type FormEvent } from 'react';
import { staffResetPassword, staffSignIn } from '@foodcourt/firebase-client/staff';
import { ForgotPassword, cx } from '@foodcourt/ui';

const FIELD = 'h-[58px] w-full rounded-[16px] bg-surface px-5 text-[1.0625rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent';
const STEPS = ['Sign in with your kitchen login', 'Tap Start service to turn on the order sound', 'Keep this screen open all day'];

/** Kitchen sign-in, like the canvas (K1): a brand panel with the three steps, and one plain form. */
export default function KitchenLogin() {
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
    <main className="min-h-[100dvh] bg-bg lg:grid lg:grid-cols-[41%_1fr]">
      <section aria-hidden className="hidden flex-col justify-between bg-[linear-gradient(135deg,#FFE3C8_0%,#FFF6EC_38%,#F6F1EA_100%)] p-14 lg:flex">
        <img src="/qrave-wordmark.png" alt="" width="420" height="149" className="h-10 w-auto self-start select-none" draggable={false} />
        <div>
          <p className="font-display text-[3.5rem] font-extrabold leading-[1.02] tracking-tight text-ink">
            Tickets in.
            <br />
            Food out.
          </p>
          <p className="mt-5 max-w-[34ch] text-[1.125rem] leading-relaxed text-ink-2">Orders for your kitchen appear here the moment a customer pays. No refreshing, no missed tickets.</p>
          <ol className="mt-8 space-y-3">
            {STEPS.map((t, i) => (
              <li key={t} className="flex items-center gap-3 text-[1rem] text-ink-2">
                <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-[#F1E4D6] text-[0.875rem] font-extrabold text-accent-ink">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="flex min-h-[100dvh] items-center justify-center px-6 py-10 lg:min-h-0 lg:border-l lg:border-line">
        <form onSubmit={(e) => void submit(e)} noValidate className="w-full max-w-[460px]">
          <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="mb-6 h-9 w-auto select-none lg:hidden" draggable={false} />
          <h1 className="font-display text-[2.5rem] font-extrabold leading-tight tracking-tight text-ink">Kitchen sign-in</h1>
          <p className="mt-3 text-[1rem] leading-relaxed text-ink-2">
            Use the kitchen email and password your shop owner gave you.
          </p>

          <label htmlFor="kitchen-email" className="mt-7 block text-[0.875rem] font-bold text-ink-2">Kitchen email</label>
          <input id="kitchen-email" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} className={cx(FIELD, 'mt-2')} />

          <label htmlFor="kitchen-password" className="mt-5 block text-[0.875rem] font-bold text-ink-2">Password</label>
          <div className="relative mt-2">
            <input id="kitchen-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cx(FIELD, 'pr-24')} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="pressable absolute right-2 top-1/2 h-10 -translate-y-1/2 rounded-[12px] bg-[#F1E4D6] px-4 text-[0.875rem] font-extrabold text-accent-ink">
              {show ? 'Hide' : 'Show'}
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-[12px] bg-danger-tint px-4 py-3 text-[0.875rem] font-semibold text-danger">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="pressable mt-6 inline-flex h-[64px] w-full items-center justify-center rounded-[18px] bg-accent text-[1.1875rem] font-extrabold text-ink disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <ForgotPassword email={email} onSend={staffResetPassword} help="No email? Ask the shop owner to set a new password." />
          <p className="mt-2 text-[0.875rem] leading-relaxed text-ink-2">
            The shop owner can also set a new password at any time in <b className="text-ink">Shop admin → Settings</b>.
          </p>
          <p className="mt-6 flex items-center justify-center gap-2 border-t border-line pt-6 text-[0.8125rem] font-semibold text-ink-3">
            Kitchen app by <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-6 w-auto" draggable={false} />
          </p>
        </form>
      </section>
    </main>
  );
}
