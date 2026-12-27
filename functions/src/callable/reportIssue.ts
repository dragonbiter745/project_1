import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { ReportIssueSchema } from '@foodcourt/shared';
import { REGION, APP_CHECK_ENFORCE } from '../config';
import { db } from '../db';
import { fileComplaint } from '../lib/complaints';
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
  let ticketInfo: { vendorId: string | null; vendorName: string | null; token: string | null } = { vendorId: null, vendorName: null, token: null };
  if (subOrderId) {
    const ticket = await db.collection('subOrders').doc(subOrderId).get();
    if (!ticket.exists || ticket.data()!.orderId !== orderId) throw new HttpsError('invalid-argument', 'That ticket is not part of this order.');
    const t = ticket.data()!;
    ticketInfo = { vendorId: t.vendorId as string, vendorName: (t.vendorName as string | undefined) ?? null, token: (t.token as string | undefined) ?? null };
  }
  return fileComplaint({ orderId, subOrderId: subOrderId ?? null, ...ticketInfo, reason, text: text || null, uid });
});
