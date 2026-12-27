import { useState } from 'react';
import { Check } from 'lucide-react';
import { Sheet } from '@foodcourt/ui';
import { cx } from '../../lib/format';
import { LANGS, setLang, setTextSize, t, useLang, type Lang, type TextSize } from '../../lib/i18n';
import { notifyError } from '../../lib/toast';
import { useUi } from './uiStore';

/* @translated */
const SIZES: Array<{ size: TextSize; name: string }> = [
  { size: 100, name: 'Normal' },
  { size: 115, name: 'Large' },
  { size: 130, name: 'Largest' },
];

/** Language and text size, one tap from Home. */
export default function LookSheet() {
  const open = useUi((s) => s.open.look);
  const close = () => useUi.getState().hide('look');
  return (
    <Sheet open={open} onClose={close} title={t('Language and text size')}>
      <LookChoices before={close} />
    </Sheet>
  );
}

/** The choices themselves, also a page of the account. `before` closes whatever holds them. */
export function LookChoices({ before }: { before: () => void }) {
  const { lang, size } = useLang();
  const [busy, setBusy] = useState<Lang | null>(null);

  const pick = (next: Lang) => {
    if (next === lang) return before();
    setBusy(next);
    before();
    // The page is drawn again in the new language; the sheet has to be fully closed first.
    window.setTimeout(() => {
      setLang(next)
        .catch(() => notifyError(t("Couldn't load that language"), { description: t('Check your internet and try again.') }))
        .finally(() => setBusy(null));
    }, 420);
  };

  const row = (on: boolean) => cx('pressable flex min-h-14 w-full items-center justify-between gap-3 rounded-[16px] px-4 py-2 text-left text-[1.0625rem] font-bold ring-inset', on ? 'bg-accent-tint text-ink ring-2 ring-[#C2410C]' : 'bg-surface text-ink ring-1 ring-line-strong');
  return (
    <>
      <h3 className="text-[0.9375rem] font-bold text-ink-2">{t('Language')}</h3>
      <ul className="mt-2 space-y-2">
        {LANGS.map((l) => (
          <li key={l.key}>
            <button type="button" lang={l.key} aria-pressed={l.key === lang} aria-busy={busy === l.key} onClick={() => pick(l.key)} className={row(l.key === lang)}>
              {l.name} {l.key === lang && <Check className="h-5 w-5 text-[#A8370A]" strokeWidth={3} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[0.875rem] leading-snug text-ink-3">{t('Dish and shop names stay the way the shop writes them.')}</p>
      <h3 className="mt-6 text-[0.9375rem] font-bold text-ink-2">{t('Text size')}</h3>
      <div className="mt-2 grid grid-cols-3 gap-2 pb-2">
        {SIZES.map((s) => (
          <button key={s.size} type="button" aria-pressed={size === s.size} onClick={() => setTextSize(s.size)} className={cx(row(size === s.size), 'flex-col !items-center justify-center text-center')}>
            <span aria-hidden style={{ fontSize: `${18 * (s.size / 100)}px` }} className="font-extrabold leading-none">
              A
            </span>
            <span className="text-[0.875rem]">{t(s.name)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
