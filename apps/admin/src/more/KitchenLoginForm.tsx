import { useState } from 'react';
import { Check } from 'lucide-react';
import { Field, FormError, inputClass } from '@foodcourt/finance-ui';
import { shopAdmin } from '@foodcourt/firebase-client/shop-admin';
import { SAVE_BUTTON } from '../menu/formStyles';

const EMAIL_KEY = 'shop-admin.kitchen-email';
const remembered = () => {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
};

/** Sets the password of the shop's order-screen (kitchen) login, so staff who left cannot use it. */
export function KitchenLoginForm() {
  const [email, setEmail] = useState(remembered);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);

  const save = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter the email your kitchen signs in with.');
    if (password.length < 8) return setError('Use at least 8 characters.');
    setError('');
    setSaving(true);
    try {
      await shopAdmin({ action: 'SET_KITCHEN_PASSWORD', kitchenEmail: email.trim(), password });
      try {
        localStorage.setItem(EMAIL_KEY, email.trim());
      } catch {
        /* remembering the email is a convenience only */
      }
      setPassword('');
      setChanged(true);
      setTimeout(() => setChanged(false), 6000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Kitchen login email" hint="The email your staff sign in with">
        {(id) => <input id={id} type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" autoCapitalize="none" placeholder="kitchen@yourshop.com" />}
      </Field>
      <Field label="New password">
        {(id) => (
          <div className="relative">
            <input id={id} type={show ? 'text' : 'password'} className={`${inputClass} pr-12`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[14px] font-bold text-accent-ink">
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
        )}
      </Field>
      <FormError text={error} />
      <button type="submit" disabled={saving} className={SAVE_BUTTON}>
        {saving ? 'Saving…' : 'Set kitchen password'}
      </button>
      {changed && (
        <p role="status" className="flex items-start gap-2 rounded-[12px] bg-ready-tint px-3.5 py-3 text-[13.5px] text-ready">
          <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} /> Password changed. Tell your kitchen staff the new one.
        </p>
      )}
      <p className="text-[12.5px] leading-relaxed text-ink-3">Change it when a staff member leaves. Tablets already signed in stay signed in until someone signs out on them.</p>
    </form>
  );
}
