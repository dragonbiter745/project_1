import { useEffect, useState } from 'react';
import { t } from '../../lib/i18n';
import { clockTime } from '../../lib/shop';
import { readSharedToken, type SharedToken } from './shareToken';
import { tokenNumber } from './useActiveOrder';

const DAY = 86_400_000;

/** A friend opened a shared token: everything they need to say at the counter, and nothing about the account behind it. */
export default function SharedTokenPage() {
  const [shared, setShared] = useState<SharedToken | null>(() => readSharedToken(window.location.hash));
  useEffect(() => {
    const on = () => setShared(readSharedToken(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const old = shared ? Date.now() - shared.at > DAY : false;
  const button = (
    <a href="#/" className="pressable mt-6 inline-flex min-h-12 items-center rounded-[14px] bg-accent px-6 text-[1rem] font-extrabold text-ink">
      {t('Order something for yourself')}
    </a>
  );
  if (!shared || old) {
    return (
      <main id="main" tabIndex={-1} className="mx-auto max-w-md px-6 py-20 text-center outline-none">
        <h1 className="font-display text-[1.75rem] font-extrabold text-ink">{old ? t('This token is from another day') : t('This link does not work')}</h1>
        <p className="mt-2 text-ink-2">{t('Ask your friend to share it again from their order.')}</p>
        {button}
      </main>
    );
  }
  return (
    <main id="main" tabIndex={-1} className="min-h-[100dvh] bg-[rgb(var(--plum))] px-5 pb-10 pt-8 text-center text-white outline-none">
      <div className="mx-auto max-w-md">
        <h1 className="text-[1.375rem] font-extrabold leading-tight">{t("Collect your friend's food at {shop}", { shop: shared.shop })}</h1>
        {shared.where && (
          <p className="mt-2 text-[1rem]">
            {t('Where')}: {shared.where}
          </p>
        )}
        <p className="mt-6 text-[0.9375rem] font-bold">{t('Token')}</p>
        <p className="font-display text-[8rem] font-extrabold leading-[0.95] text-accent" aria-hidden>
          {tokenNumber(shared.token)}
        </p>
        <p className="font-mono text-[1.125rem] font-bold tracking-wider">{shared.token}</p>
        {shared.code && (
          <div className="mx-auto mt-5 w-fit rounded-[18px] bg-white px-7 py-4 text-ink">
            <p className="text-[0.875rem] font-bold text-ink-2">{t('Pickup code')}</p>
            <p className="font-mono text-[2.75rem] font-extrabold leading-none tracking-[0.12em]">{shared.code}</p>
          </div>
        )}
        {shared.items && <p className="mt-5 text-[1rem] [overflow-wrap:anywhere]">{shared.items}</p>}
        <p className="mt-5 text-[0.9062rem] text-white/85">
          {t('Ordered at {time}', { time: clockTime(shared.at) })}. {t('This page does not update. Ask your friend, or the counter, if the food is ready.')}
        </p>
        {button}
      </div>
    </main>
  );
}
