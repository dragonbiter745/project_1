import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { ReportIssueSchema, type SubOrder } from '@foodcourt/shared';
import { REGION, APP_CHECK_ENFORCE } from '../config';
import { db } from '../db';
import { fileComplaint, type ComplaintInput } from '../lib/complaints';
import { limitShared, requireUid } from '../lib/guard';

/** Diners report a problem with their own order; validated and rate-limited instead of an open client write. */
export const reportIssue = onCall({ region: REGION, enforceAppCheck: APP_CHECK_ENFORCE, maxInstances: 20, timeoutSeconds: 15 }, async (req) => {
  const uid = requireUid(req);
  await limitShared(`issue:${uid}`, 5, 3600);
  const parsed = ReportIssueSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid report.');
  const { orderId, subOrderId, reason, text } = parsed.data;
  const order = await db.collection('orders').doc(orderId).get();
  if (!order.exists || order.data()!.uid !== uid) throw new HttpsError('permission-denied', 'You can only report your own orders.');
  let ticketInfo: Pick<ComplaintInput, 'vendorId' | 'vendorName' | 'token' | 'pickupCode' | 'customerName' | 'dishes'> = { vendorId: null, vendorName: null, token: null, pickupCode: null, customerName: null, dishes: null };
  if (subOrderId) {
    const ticket = await db.collection('subOrders').doc(subOrderId).get();
    if (!ticket.exists || ticket.data()!.orderId !== orderId) throw new HttpsError('invalid-argument', 'That ticket is not part of this order.');
    const t = ticket.data() as SubOrder;
    ticketInfo = {
      vendorId: t.vendorId,
      vendorName: t.vendorName ?? null,
      token: t.token ?? null,
      pickupCode: t.pickupCode ?? null,
      customerName: t.customerDisplay || null,
      dishes: t.items.map((i) => `${i.qty} × ${i.name}`).join(', ').slice(0, 500),
    };
  }
  return fileComplaint({ orderId, subOrderId: subOrderId ?? null, ...ticketInfo, reason, text: text || null, uid });
});
