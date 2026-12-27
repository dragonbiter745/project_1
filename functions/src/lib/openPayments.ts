import { logger } from 'firebase-functions/v2';
import { FieldValue } from 'firebase-admin/firestore';
import { canTransitionOrder, type Order } from '@foodcourt/shared';
import { db } from '../db';
import { holdRef } from './coupons';
import { isOnlineOrder } from './orders';
import { settleCapture } from './payments';
import { getCapturedPayment } from './razorpay';

/**
 * One open payment per diner. A diner who closes the payment window, changes the cart and presses Pay again would
 * otherwise have two payable orders: approve both UPI requests and two meals are cooked. Before a new payment
 * opens, each older unpaid order is settled if its money already arrived, or expired. Money that still arrives for
 * an expired order takes the existing late-payment path and goes back in full, so nothing is ever kept.
 *
 * An order closed here is not an abandoned payment (no strike), and it lets go of its coupon at once.
 * Returns the id of an older order that turned out to be paid.
 */
export async function closeOlderPayments(uid: string, keepOrderId: string, now = Date.now()): Promise<string | null> {
  const open = await db.collection('orders').where('uid', '==', uid).where('status', '==', 'PENDING_PAYMENT').limit(10).get();
  let paid: string | null = null;
  for (const doc of open.docs) {
    const order = doc.data() as Order;
    if (doc.id === keepOrderId || !isOnlineOrder(order)) continue;
    if (order.payment.rzpOrderId) {
      try {
        const captured = await getCapturedPayment(order.payment.rzpOrderId);
        if (captured) {
          const outcome = await settleCapture(doc.id, { amountPaise: captured.amount, rzpPaymentId: captured.id, method: captured.method ?? 'RECONCILED' });
          if (outcome === 'created' || outcome === 'already') paid = doc.id;
          continue;
        }
      } catch (err) {
        // Razorpay cannot be asked: expiring is still safe, the webhook and the sweeper refund a payment that shows up.
        logger.warn('Older payment not checked', { orderId: doc.id, err: (err as Error).message });
      }
    }
    // In a transaction: a webhook can settle the order between the check above and this write.
    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(doc.ref)).data() as Order | undefined;
      if (!fresh || !canTransitionOrder(fresh.status, 'EXPIRED')) return;
      const hold = fresh.coupon ? holdRef(fresh.coupon.code, uid) : null;
      const owner = hold ? ((await tx.get(hold)).data()?.orderId as string | undefined) : undefined;
      const coupon = fresh.coupon ? db.collection('coupons').doc(fresh.coupon.code) : null;
      const couponExists = coupon ? (await tx.get(coupon)).exists : false;
      tx.update(doc.ref, { status: 'EXPIRED', 'payment.status': 'FAILED', expiredAt: now, supersededBy: keepOrderId, updatedAt: now });
      if (hold && owner === doc.id) tx.delete(hold);
      if (coupon && couponExists) tx.update(coupon, { [`pending.${doc.id}`]: FieldValue.delete() });
    });
  }
  return paid;
}
