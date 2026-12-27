import { useEffect, useId, useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/authStore';
import { cx } from '../../lib/format';
import { said, t } from '../../lib/i18n';
import { notify, notifyError } from '../../lib/toast';
import type { PickupSession } from '../session/session';
import { useUi } from '../ui/uiStore';
import { accountCall, rememberDetails, type AccountProfile } from './account';
import { renameSession } from '../session/session';
import { useProfile } from './profileStore';
import { Button, Sheet } from '@foodcourt/ui';
import { LegalLink } from '../ui/LegalLinks';

const fieldClass =
  'min-h-[3.25rem] w-full rounded-[14px] bg-surface px-4 text-md text-ink outline-none ring-1 ring-inset ring-line-strong transition-shadow duration-150 placeholder:text-ink-3 focus:ring-2 focus:ring-accent';

/**
 * The name called out at the counter and the mobile number for your payment receipt.
 * Opens once straight after a sign-in that left them missing, and at checkout if the number is still missing.
 * Guests keep these on this phone; signed-in diners save them to their account.
 */
export function DetailsSheet({ session }: { session: PickupSession | null }) {
  const open = useUi((s) => s.open.details);
  const welcome = useUi((s) => s.detailsMode === 'welcome');
  const hide = useUi((s) => s.hide);
  const member = useAuth((s) => Boolean(s.user?.member));
  const saved = useProfile((s) => s.profile);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const [pending, setPending] = useState(false);
  const ids = { form: useId(), phone: useId(), phoneHelp: useId(), phoneError: useId(), name: useId(), nameHelp: useId() };

  useEffect(() => {
    if (!open) return;
    setPhone(saved?.phone ?? '');
    setName(saved?.name && saved.name !== 'REVA diner' ? saved.name : '');
    setError('');
    setNameError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => hide('details');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const badName = member && name.trim().length < 2;
    const badPhone = !/^[6-9]\d{9}$/.test(phone);
    setNameError(badName ? t('Enter your name, at least 2 letters.') : '');
    setError(badPhone ? t('Enter a 10-digit mobile number.') : '');
    if (badName || badPhone) return;
    const displayName = name.trim().length >= 2 ? name.trim() : saved?.name || `Diner ${phone.slice(-4)}`;
    setPending(true);
    try {
      if (member) {
        const { profile } = await accountCall<{ profile: AccountProfile }>({ action: 'UPDATE_PROFILE', ...(session ? { sessionId: session.id } : {}), phone, name: displayName });
        rememberDetails(profile);
        renameSession(profile.name);
      } else {
        useProfile.getState().signIn({ name: displayName, phone, studentId: saved?.studentId });
      }
      close();
      if (welcome) notify(t("You're in, {name}", { name: displayName.split(' ')[0]! }), { description: t('Coupons you get will show up in your account.') });
      else notify(t('Details saved'), { description: t('Tap Pay to finish your order.') });
    } catch (err) {
      notifyError(t("Couldn't save your details"), { description: said((err as Error).message) || t('Try again.') });
    } finally {
      setPending(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={welcome ? t('One last step') : t('Your details')}
      description={welcome ? t('Check your name and add your mobile number.') : t('For your payment receipt and the counter call-out.')}
      footer={
        <div className="space-y-1">
          <button type="submit" form={ids.form} disabled={pending} className="pressable min-h-[3.375rem] w-full rounded-[14px] bg-accent text-[1rem] font-extrabold text-ink disabled:opacity-60">
            {pending ? t('Saving…') : welcome ? t('Done') : t('Save and continue')}
          </button>
          <Button variant="ghost" block onClick={close}>
            {welcome ? t('Later') : t('Cancel')}
          </Button>
        </div>
      }
    >
      <form id={ids.form} onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
        <div className="space-y-2">
          <label htmlFor={ids.name} className="block text-sm font-medium text-ink">
            {t('Name on your food token')} {!member && <span className="font-normal text-ink-3">{t('(optional)')}</span>}
          </label>
          <input
            id={ids.name}
            type="text"
            autoComplete="given-name"
            value={name}
            maxLength={40}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            aria-invalid={Boolean(nameError)}
            aria-describedby={ids.nameHelp}
            placeholder={t('Ananya')}
            className={cx(fieldClass, nameError && 'ring-2 ring-danger/60 focus:ring-danger/60')}
          />
          <p id={ids.nameHelp} role={nameError ? 'alert' : undefined} className={cx('text-sm', nameError ? 'text-danger' : 'text-ink-3')}>
            {nameError || t('Shown on your food tokens at the counter.')}
          </p>
        </div>
        <div className="space-y-2">
          <label htmlFor={ids.phone} className="block text-sm font-medium text-ink">
            {t('Mobile number')}
          </label>
          <div
            className={cx(
              'flex min-h-[3.25rem] items-center rounded-[14px] bg-surface ring-1 ring-inset ring-line-strong transition-shadow duration-150 focus-within:ring-2',
              error ? 'ring-2 ring-danger/60 focus-within:ring-danger/60' : 'focus-within:ring-accent'
            )}
          >
            <span className="pl-3.5 pr-2 text-md font-medium text-ink-3" aria-hidden>
              +91
            </span>
            <input
              id={ids.phone}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              autoFocus
              maxLength={10}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value.replace(/\D/g, ''));
                if (error) setError('');
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? ids.phoneError : ids.phoneHelp}
              placeholder="98765 43210"
              className="h-full min-w-0 flex-1 bg-transparent pr-3.5 text-md tabular-nums tracking-wide text-ink outline-none placeholder:text-ink-3"
            />
          </div>
          {error ? (
            <p id={ids.phoneError} role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : (
            <p id={ids.phoneHelp} className="text-sm text-ink-3">
              {t("The payment gateway sends your receipt to it. We don't call or text you.")}
            </p>
          )}
        </div>
        <p className="text-xs text-ink-3">
          {t('How we use and protect these details:')}{' '}<LegalLink page="privacy" />.
        </p>
      </form>
    </Sheet>
  );
}
