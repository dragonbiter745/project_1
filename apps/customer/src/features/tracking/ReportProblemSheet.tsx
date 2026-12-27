import { useEffect, useId, useState } from 'react';
import { reportIssue } from '../../lib/firebase';
import { cx } from '../../lib/format';
import { said, t } from '../../lib/i18n';
import { notify, notifyError } from '../../lib/toast';
import { Button, Sheet } from '@foodcourt/ui';

export interface ReportTarget {
  orderId: string;
  subOrderId?: string;
  vendorId?: string;
  vendorName?: string;
}

/* @translated */
const REASONS = ['Wrong item', 'Something is missing', 'Taking too long', 'Food quality', 'Allergy or food safety', 'Payment problem', 'I need help to collect or use Qrave', 'Something else'] as const;

export function ReportProblemSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const textId = useId();

  useEffect(() => {
    if (!target) return;
    setReason(null);
    setText('');
  }, [target]);

  const submit = async () => {
    if (!target || !reason) return;
    setSending(true);
    try {
      const number = await reportIssue({
        orderId: target.orderId,
        subOrderId: target.subOrderId,
        vendorId: target.vendorId,
        reason,
        text,
      });
      notify(number ? `${t('Report sent')}: ${number}` : t('Report sent'), {
        duration: 8000,
        description: t('The reply comes on this order.'),
      });
      onClose();
    } catch (err: unknown) {
      console.error('reportIssue failed:', err);
      const e = err as { code?: string; message?: string };
      const reply = ['functions/resource-exhausted', 'functions/failed-precondition', 'functions/already-exists'].includes(e.code ?? '') ? e.message : null;
      notifyError(t("Couldn't send your report"), { duration: 10_000, description: said(reply ?? '') || t('Check your internet and try again.') });
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title={t('Report a problem')}
      description={target?.vendorName ? t('About your {shop} order', { shop: target.vendorName }) : undefined}
      footer={
        <Button size="lg" block disabled={!reason} loading={sending} onClick={submit}>
          {t('Send report')}
        </Button>
      }
    >
      <fieldset>
        <legend className="mb-3 text-sm font-medium text-ink">{t('What went wrong?')}</legend>
        <div className="space-y-2">
          {REASONS.map((option) => {
            const selected = reason === option;
            return (
              <label
                key={option}
                className={cx(
                  'pressable flex min-h-12 py-2 cursor-pointer items-center gap-3 rounded-field px-4 ring-1 ring-inset transition-colors duration-150',
                  selected ? 'bg-accent-tint text-ink ring-accent-line' : 'bg-surface text-ink-2 ring-line'
                )}
              >
                <input
                  type="radio"
                  name="issue-reason"
                  value={option}
                  checked={selected}
                  onChange={() => setReason(option)}
                  className="h-4 w-4 accent-[rgb(var(--accent-ink))]"
                />
                <span className="text-base font-medium">{t(option)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-5 space-y-2">
        <label htmlFor={textId} className="block text-sm font-medium text-ink">
          {t('Anything else?')} <span className="font-normal text-ink-3">({t('optional')})</span>
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={t('Tell us what happened')}
          className="w-full resize-none rounded-field bg-surface-2 px-3.5 py-3 text-md text-ink outline-none transition-[background-color,box-shadow] duration-150 placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:ring-accent/50"
        />
      </div>
    </Sheet>
  );
}
