import type { Order } from '@foodcourt/shared';
import { t } from '../../lib/i18n';

/** The problem this diner reported on a ticket: its number, and the team's reply once there is one. */
export function ComplaintNote({ order, ticketId }: { order: Pick<Order, 'complaints'> | null | undefined; ticketId: string }) {
  const c = order?.complaints?.[ticketId];
  if (!c) return null;
  return (
    <div role="status" className="mt-3 rounded-field bg-accent-tint px-3 py-2.5 text-left text-sm text-ink">
      <p className="font-semibold">
        {t('Your report {no}', { no: c.number })} · {c.status === 'answered' ? t('answered') : t('waiting for a reply')}
      </p>
      {c.status === 'answered' && c.reply && <p className="mt-1 text-ink-2 [overflow-wrap:anywhere]">{c.reply}</p>}
    </div>
  );
}
