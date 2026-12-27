import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import {
  VENDOR_ACTION_STEPS,
  UNDO_ACCEPT_MS,
  VendorActionSchema,
  calculatePointsEarned,
  canApplyVendorAction,
  type GlobalConfig,
  type SubOrder,
} from '@foodcourt/shared';
import { REGION } from '../config';
import { db } from '../db';
import { RUNNERS, limitLocal, requireLevel, requireUid, roleOf } from '../lib/guard';
import { syncParentStatus, timelineKey } from '../lib/orders';
import { whoIs } from '../lib/pins';
import { refundOwed } from '../lib/refunds';

/**
 * Every kitchen status change goes through here and the shared status machine. Shop staff can only
 * touch their own shop's tickets; only the court master can cancel.
 */
export const vendorAction = onCall({ region: REGION, maxInstances: 50, concurrency: 80, timeoutSeconds: 20 }, async (req) => {
  const uid = requireUid(req);
  const { role, vendorId: staffVendor } = roleOf(req);
  // The shop's money login has its own refund action (complaintAction); tickets are run from the kitchen screen.
  if (!role || role === 'vendorFinance') throw new HttpsError('permission-denied', 'Sign in with a kitchen or manager account.');
  limitLocal(`vendor:${uid}`, 400, 300);

  if (role === 'master') requireLevel(req, RUNNERS);
  const parsed = VendorActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid action.');
  const { subOrderId, action, prepTimeOverrideMin, reason, pin, minutes } = parsed.data;
  if ((action === 'REJECT' || action === 'CANCEL') && !reason) throw new HttpsError('invalid-argument', 'Give the diner a reason.');

  const ref = db.collection('subOrders').doc(subOrderId);

  // More time on a ticket that is cooking: the diner's waiting time moves with it.
  if (action === 'ADD_TIME') {
    return db.runTransaction(async (tx) => {
      const t = (await tx.get(ref)).data() as SubOrder | undefined;
      if (!t) throw new HttpsError('not-found', 'That ticket no longer exists.');
      if (role !== 'master' && staffVendor !== t.vendorId) throw new HttpsError('permission-denied', 'This ticket belongs to another shop.');
      if (t.status !== 'ACCEPTED' && t.status !== 'PREPARING') throw new HttpsError('failed-precondition', 'Only an order that is cooking can be given more time.');
      const extraMin = Math.min(120, (t.extraMin ?? 0) + (minutes ?? 5));
      const updatedAt = Date.now();
      tx.update(ref, { extraMin, updatedAt, updatedBy: uid });
      return { subOrderId, status: t.status, extraMin, updatedAt };
    });
  }

  // Money goes back: when the shop uses staff PINs, the record names the person, and cash needs an approver.
  // A diner's unaccepted order can be refused without one, so a busy kitchen is never slowed down.
  let person: string | null = null;
  if ((action === 'REJECT' || action === 'CANCEL') && role !== 'master') {
    const t = (await ref.get()).data() as SubOrder | undefined;
    if (t && t.vendorId === staffVendor && (t.source === 'counter' || action === 'CANCEL')) person = (await whoIs(t.vendorId, pin, t.source === 'counter'))?.name ?? null;
  }

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'That ticket no longer exists.');
    const ticket = snap.data() as SubOrder;
    const isMaster = role === 'master';
    if (!isMaster && staffVendor !== ticket.vendorId) throw new HttpsError('permission-denied', 'This ticket belongs to another shop.');
    // A kitchen may give up on a ticket it accepted but has not finished (ran out of an ingredient); the diner is
    // refunded. A ready ticket is food on the counter: only the court manager can cancel that.
    if (action === 'CANCEL' && !isMaster && ticket.status !== 'ACCEPTED' && ticket.status !== 'PREPARING') throw new HttpsError('permission-denied', 'Only the court manager can cancel this ticket.');
    if (!canApplyVendorAction(ticket.status, action)) {
      throw new HttpsError('failed-precondition', `This ticket is already ${ticket.status.toLowerCase().replace('_', ' ')}.`);
    }
    const now = Date.now();
    const steps = VENDOR_ACTION_STEPS[action];
    const updates: Record<string, unknown> = { status: steps[steps.length - 1], updatedAt: now, updatedBy: uid };
    for (const s of steps) updates[`ts.${timelineKey[s]}`] = now;
    if (action === 'UNDO_READY') updates['ts.ready'] = FieldValue.delete();
    if (action === 'UNDO_ACCEPT') {
      if (now - (ticket.ts.accepted ?? 0) > UNDO_ACCEPT_MS) throw new HttpsError('failed-precondition', 'It is too late to undo. Use "Can\'t make" to give the money back.');
      delete updates[`ts.${timelineKey.NEW}`];
      Object.assign(updates, { 'ts.accepted': FieldValue.delete(), 'ts.preparing': FieldValue.delete(), extraMin: FieldValue.delete(), reopenedAt: now });
    }
    if (action === 'NOT_COLLECTED') updates.notCollected = true;
    if (person) updates.cancelledBy = person;
    if (prepTimeOverrideMin) updates.prepTimeOverrideMin = prepTimeOverrideMin;
    if (action === 'REJECT') updates.rejectReason = reason;
    if (action === 'CANCEL') updates.cancelReason = reason;
    // The refund owed is written with the rejection itself, so it exists even if no trigger ever runs.
    if (action === 'REJECT' || action === 'CANCEL') updates.refund = refundOwed(ticket.paymentMode, now);
    tx.update(ref, updates);
    return { ticket, status: updates.status as string, now };
  });

  // Rejecting and cancelling move a diner's money: record who did it, when and why.
  if (action === 'REJECT' || action === 'CANCEL') {
    await db
      .collection('auditLogs')
      .add({ at: result.now, by: typeof req.auth?.token.email === 'string' ? req.auth.token.email : uid, area: 'kitchen', action, subOrderId, orderId: result.ticket.orderId, vendorId: result.ticket.vendorId, token: result.ticket.token, reason: reason ?? null, ...(person ? { person } : {}) })
      .catch(() => undefined);
  }

  // Only these steps can change the order's overall status (all collected, or a ticket refunded); accepting,
  // marking ready and undoing ready never can, so they skip the query and read the re-check would cost.
  if (action === 'COLLECTED' || action === 'NOT_COLLECTED' || action === 'REJECT' || action === 'CANCEL') await syncParentStatus(result.ticket.orderId);

  // Loyalty points on collection, idempotent per ticket.
  if (action === 'COLLECTED' && result.ticket.uid) {
    const config = (await db.collection('config').doc('global').get()).data() as GlobalConfig | undefined;
    const points = config?.flags.loyaltyEnabled ? calculatePointsEarned(result.ticket.subtotalPaise) : 0;
    if (points > 0) {
      const ledgerRef = db.collection('pointsLedger').doc(`earn_${subOrderId}`);
      await db.runTransaction(async (tx) => {
        if ((await tx.get(ledgerRef)).exists) return;
        tx.set(ledgerRef, { uid: result.ticket.uid, orderId: result.ticket.orderId, subOrderId, type: 'earn', points, createdAt: result.now, notes: `Earned from ${result.ticket.token}` });
        tx.set(db.collection('users').doc(result.ticket.uid!), { pointsBalance: FieldValue.increment(points), lifetimeSpendPaise: FieldValue.increment(result.ticket.subtotalPaise) }, { merge: true });
      });
    }
  }
  return { subOrderId, status: result.status, updatedAt: result.now };
});
