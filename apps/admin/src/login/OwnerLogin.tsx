import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { staffResetPassword, staffSignIn } from '@foodcourt/firebase-client/staff';
import { ForgotPassword, cx } from '@foodcourt/ui';

const FIELD = 'h-[52px] w-full rounded-[14px] bg-surface px-4 text-[1rem] text-ink outline-none ring-1 ring-inset ring-line-strong placeholder:text-ink-3 focus:ring-2 focus:ring-accent';

/** Shop admin sign-in, like the canvas (O0 on a desktop, P0 on a phone): a brand panel and one plain form. */
export default function OwnerLogin() {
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
    <main className="min-h-[100dvh] bg-bg md:grid md:grid-cols-2">
      <section aria-hidden className="relative hidden flex-col justify-end overflow-hidden bg-[linear-gradient(135deg,#FFE3C8_0%,#FFF6EC_38%,#F6F1EA_100%)] p-14 md:flex">
        <img src="/favicon.png" alt="" width={72} height={72} className="mb-6 h-[72px] w-[72px] rounded-full" />
        <p className="font-display text-[3rem] font-bold leading-[1.05] tracking-tight text-ink">
          Your shop,
          <br />
          your menu, your money.
        </p>
        <p className="mt-4 text-[1.0625rem] text-ink-2">Orders are handled in the kitchen app. This site is for the owner.</p>
      </section>

      <section className="flex min-h-[100dvh] items-center justify-center px-6 py-10 md:min-h-0 md:border-l md:border-line">
        <form onSubmit={(e) => void submit(e)} className="w-full max-w-[420px]" noValidate>
          <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-9 w-auto select-none" draggable={false} />
          <h1 className="mt-5 font-display text-[2.125rem] font-bold leading-tight tracking-tight text-ink">Shop admin</h1>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">Manage your menu, shop details and earnings. Use your shop owner login, not the kitchen one.</p>

          <label className="mt-5 block text-[0.8438rem] font-bold text-ink-2" htmlFor="owner-email">Email</label>
          <input id="owner-email" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@yourshop.com" className={cx(FIELD, 'mt-1.5')} />

          <label className="mt-4 block text-[0.8438rem] font-bold text-ink-2" htmlFor="owner-password">Password</label>
          <div className="relative mt-1.5">
            <input id="owner-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cx(FIELD, 'pr-12')} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-1.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-ink-3">
              {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-[12px] bg-danger-tint px-4 py-3 text-[0.875rem] font-semibold text-danger">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="pressable mt-4 inline-flex h-[54px] w-full items-center justify-center rounded-[14px] bg-accent text-[1rem] font-bold text-ink disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <ForgotPassword email={email} onSend={staffResetPassword} help="Nothing after a few minutes? Ask Qrave." />
          <p className="mt-5 flex items-center gap-2 text-[0.7812rem] font-semibold text-ink-3">
            Shop admin by <img src="/qrave-wordmark.png" alt="Qrave" width="420" height="149" className="h-5 w-auto" draggable={false} />
          </p>
        </form>
      </section>
    </main>
  );
}
