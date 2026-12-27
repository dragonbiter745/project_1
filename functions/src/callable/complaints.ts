import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { ComplaintActionSchema, SHOP_REFUND_WINDOW_DAYS, type SubOrder } from '@foodcourt/shared';
import { REGION } from '../config';
import { db } from '../db';
import { answerComplaint, answerTicketComplaint } from '../lib/complaints';
import { whoIs } from '../lib/pins';
import { limitShared, requireLevel, requireSecondFactor, requireUid, roleOf } from '../lib/guard';

/**
 * Complaints and bad-food refunds, for the shop itself (owner or kitchen login) and the court manager.
 * REFUND gives the diner back everything they paid for this ticket, once, and takes that amount off what the
 * court pays the shop. Only the debt is written here; onTicketFailed and the sweeper send it, like any refund.
 */
export const complaintAction = onCall({ region: REGION, maxInstances: 20, timeoutSeconds: 20 }, async (req) => {
  const uid = requireUid(req);
  const { role, vendorId: ownShop } = roleOf(req);
  if (!role) throw new HttpsError('permission-denied', 'Sign in with a shop or manager account.');
  if (role === 'master') {
    requireLevel(req, ['owner', 'manager', 'finance']);
    requireSecondFactor(req);
  }
  await limitShared(`complaint-action:${uid}`, 60, 300);
  const parsed = ComplaintActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid request.');
  const input = parsed.data;
  const by = typeof req.auth?.token.email === 'string' ? req.auth.token.email : uid;
  const from = role === 'master' ? 'manager' : 'shop';
  const now = Date.now();
  const mayTouch = (vendorId: unknown) => role === 'master' || (typeof vendorId === 'string' && vendorId === ownShop);
  const audit = (details: Record<string, unknown>) => db.collection('auditLogs').add({ at: now, by, area: 'complaints', ...details });

  if (input.action === 'REPLY') {
    const issue = (await db.collection('issues').doc(input.issueId).get()).data();
    if (!issue) throw new HttpsError('not-found', 'No such complaint.');
    if (!mayTouch(issue.vendorId)) throw new HttpsError('permission-denied', 'This complaint is about another shop.');
    if ((await answerComplaint(input.issueId, input.reply, by, from, now)) === 'missing') throw new HttpsError('not-found', 'No such complaint.');
    await audit({ action: 'REPLY', issueId: input.issueId, reply: input.reply });
    return { status: 'answered' };
  }

  const ref = db.collection('subOrders').doc(input.subOrderId);
  // Owner and manager sign in as themselves; a shared kitchen login says who with a PIN (when the shop uses them).
  const person = role === 'vendorAdmin' || role === 'vendorStaff' ? ((await whoIs(ownShop ?? '', input.pin, false))?.name ?? null) : null;
  const outcome = await db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as SubOrder | undefined;
    if (!t) throw new HttpsError('not-found', 'That order no longer exists.');
    if (!mayTouch(t.vendorId)) throw new HttpsError('permission-denied', 'This order belongs to another shop.');
    if (t.refund?.paidBy === 'shop') return { t, first: false };
    if (t.refund) throw new HttpsError('failed-precondition', 'This order was already refunded.');
    if (t.status !== 'COLLECTED') throw new HttpsError('failed-precondition', 'Mark the order collected first. If you cannot make it, use "Can\'t make" and the refund goes out by itself.');
    if (t.paymentMode !== 'ONLINE') throw new HttpsError('failed-precondition', 'This order was paid at your counter. Give the money back there.');
    if (role !== 'master' && now - (t.ts.collected ?? t.ts.placed) > SHOP_REFUND_WINDOW_DAYS * 86_400_000) throw new HttpsError('failed-precondition', `Only the court manager can refund an order older than ${SHOP_REFUND_WINDOW_DAYS} days.`);
    tx.update(ref, { refund: { status: 'REQUIRED', amountPaise: 0, paidBy: 'shop', updatedAt: now } satisfies SubOrder['refund'], updatedAt: now, updatedBy: uid });
    return { t, first: true };
  });
  if (!outcome.first) return { status: 'already-refunded' };
  await audit({ action: 'REFUND', subOrderId: input.subOrderId, orderId: outcome.t.orderId, vendorId: outcome.t.vendorId, token: outcome.t.token, reply: input.reply, ...(person ? { person } : {}) });
  // If the diner had complained about this ticket, the message answers it.
  await answerTicketComplaint(outcome.t.orderId, input.subOrderId, input.reply, by, from, now);
  return { status: 'refunding' };
});
