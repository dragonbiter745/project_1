import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { REFUNDABLE_STATUSES, type SubOrder, type UserProfile } from '@foodcourt/shared';
import { CUSTOMER_URL, DATABASE, REGION } from '../config';
import { db } from '../db';
import { sendPush, tokensFor, type PushPayload } from '../lib/push';

/** What a diner's phone says when one shop's part of their order changes; null means stay quiet. */
export function ticketMessage(t: Pick<SubOrder, 'status' | 'vendorName' | 'token' | 'pickupCode' | 'rejectReason' | 'cancelReason' | 'paymentMode'>): Omit<PushPayload, 'link'> | null {
  const shop = t.vendorName || 'The shop';
  if (t.status === 'READY') return { title: `${shop}: your food is ready`, body: t.pickupCode ? `Token ${t.token}. Tell the counter your pickup code ${t.pickupCode}.` : `Show token ${t.token} at the counter.` };
  if (REFUNDABLE_STATUSES.has(t.status)) {
    const why = t.rejectReason ?? t.cancelReason;
    const money = t.paymentMode === 'COUNTER' ? 'Ask at the counter for your money back.' : 'Your refund for this part is on its way.';
    return { title: `${shop} couldn't make your order`, body: `Token ${t.token}.${why ? ` ${why}.` : ''} ${money}` };
  }
  return null;
}

/** Pushes a ticket change to the diner's phones, unless they turned order updates off. */
export async function notifyTicket(ticketId: string, t: SubOrder): Promise<'sent' | 'quiet' | 'off' | 'no-phone'> {
  const message = ticketMessage(t);
  if (!message) return 'quiet';
  return sendTicketPush(ticketId, t, message);
}

/** One message about one ticket to the diner's phones, unless they turned order updates off. */
export async function sendTicketPush(ticketId: string, t: SubOrder, message: Omit<PushPayload, 'link'>): Promise<'sent' | 'quiet' | 'off' | 'no-phone'> {
  if (!t.uid) return 'quiet';
  const user = (await db.collection('users').doc(t.uid).get()).data() as Partial<UserProfile> | undefined;
  if (user?.prefs?.orderUpdates === false) return 'off';
  const tokens = await tokensFor([t.uid]);
  if (tokens.length === 0) return 'no-phone';
  const base = CUSTOMER_URL.value();
  const link = `${base}/order?order_id=${t.orderId}`;
  await sendPush(tokens, { ...message, link, tag: ticketId });
  return 'sent';
}

export const onTicketNotify = onDocumentUpdated({ document: 'subOrders/{id}', database: DATABASE, region: REGION, retry: false }, async (event) => {
  const before = event.data?.before.data() as SubOrder | undefined;
  const after = event.data?.after.data() as SubOrder | undefined;
  if (!before || !after || before.status === after.status) return;
  await notifyTicket(event.params.id, after);
});
