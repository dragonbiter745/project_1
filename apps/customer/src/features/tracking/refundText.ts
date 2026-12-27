import { formatPaise, type Order, type SubOrder } from '@foodcourt/shared';
import { t } from '../../lib/i18n';

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** What happened to the money of one shop's part: how much, since when, and how long it takes. One wording everywhere. */
export function ticketRefundText(sub: Pick<SubOrder, 'refund' | 'paymentMode'>): string {
  const r = sub.refund;
  if (r?.status === 'NOT_REQUIRED') return t('You paid nothing online for it.');
  if (sub.paymentMode === 'COUNTER') return t('You paid at the counter, so ask there for your money.');
  if (!r?.amountPaise) return t('Your money is on its way back. It takes 5 to 7 working days.');
  const vars = { amount: formatPaise(r.amountPaise), date: day.format(r.updatedAt ?? Date.now()) };
  if (r.status === 'PROCESSED') return t('{amount} was sent back to the way you paid on {date}. Banks take 5 to 7 working days to show it.', vars);
  if (r.status === 'FAILED') return t('Your refund of {amount} is delayed. Our team has been told and will send it.', vars);
  return t('{amount} is on its way back to the way you paid. It takes 5 to 7 working days.', vars);
}

/** A payment that landed after its order had closed: no food, all the money back. */
export function lateRefundText(r: NonNullable<Order['lateRefund']>): string {
  const vars = { amount: formatPaise(r.amountPaise), date: day.format(r.updatedAt ?? r.createdAt) };
  const start = r.reason === 'late' ? t('The order had already closed, so no shop is making it.') : t('The amount did not match the order, so no shop is making it.');
  if (r.status === 'PROCESSED') return `${start} ${t('{amount} was sent back to the way you paid on {date}. Banks take 5 to 7 working days to show it.', vars)}`;
  if (r.status === 'FAILED') return `${start} ${t('Your refund of {amount} is delayed. Our team has been told and will send it.', vars)}`;
  return `${start} ${t('{amount} is on its way back to the way you paid. It takes 5 to 7 working days.', vars)}`;
}
