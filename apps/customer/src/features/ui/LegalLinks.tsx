import { LEGAL_LABELS, LEGAL_PAGES, legalUrl, type LegalPage } from '@foodcourt/shared';
import { cx } from '@foodcourt/ui';
import { t } from '../../lib/i18n';

/** One legal page, opened in a new tab so the cart and any half-filled form stay put. */
export function LegalLink({ page, children }: { page: LegalPage; children?: string }) {
  return (
    <a href={legalUrl(page)} target="_blank" rel="noopener" className="font-medium text-ink-2 underline decoration-line underline-offset-4 hover:text-ink">
      {children ?? t(LEGAL_LABELS[page])}
      <span className="sr-only"> ({t('opens in a new tab')})</span>
    </a>
  );
}

/** The footer every diner screen carries: all the legal pages. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label={t('Legal')} className={cx('flex flex-wrap justify-center gap-x-4 gap-y-1 text-[0.8125rem] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center', className)}>
      {LEGAL_PAGES.map((page) => (
        <LegalLink key={page} page={page} />
      ))}
      {/* Menu photos under Creative Commons licences name their photographers here. */}
      <a href="/photo-credits.html" target="_blank" rel="noopener" className="font-medium text-ink-2 underline decoration-line underline-offset-4 hover:text-ink">
        {t('Photo credits')}<span className="sr-only"> ({t('opens in a new tab')})</span>
      </a>
    </nav>
  );
}
