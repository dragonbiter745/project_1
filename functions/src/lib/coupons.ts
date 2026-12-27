import * as crypto from 'crypto';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { evaluateCoupon, normaliseCode, type Coupon, type CouponLine, type CustomerRecord, type Order } from '@foodcourt/shared';
import { db } from '../db';

// Coupon checks for checkout, and the bookkeeping once a discounted order is paid. The court pays
// the discount, so nothing here touches a shop's ticket or commission.

export const couponRef = (code: string) => db.collection('coupons').doc(code);
const useRef = (code: string, uid: string) => db.collection('couponUses').doc(`${code}_${uid}`);
export const holdRef = (code: string, uid: string) => db.collection('couponHolds').doc(`${code}_${uid}`);

/**
 * A coupon stays held past the payment window: the order is still payable until the sweeper expires it
 * (window + 5 minutes, later if Razorpay is slow to answer). A coupon order paid after this grace is treated as
 * late and refunded (lib/orders.ts), so the coupon can never be used by two orders at once.
 */
export const COUPON_HOLD_GRACE_MS = 10 * 60_000;

/**
 * One person, whatever account they are on: a one-way code of their confirmed email. Someone who deletes their
 * account and signs up again with the same address gets the same code, so "once per person" stays once. Gmail's
 * dots and +tags are the same inbox. Null for guests and unconfirmed addresses, who get no such offers at all.
 */
export function personOf(req: Pick<CallableRequest, 'auth'>): string | null {
  const t = (req.auth?.token ?? {}) as { email?: string; email_verified?: boolean; firebase?: { sign_in_provider?: string } };
  if (!t.email || (t.firebase?.sign_in_provider === 'password' && t.email_verified !== true)) return null;
  const [name = '', host = ''] = t.email.trim().toLowerCase().split('@');
  const gmail = host === 'gmail.com' || host === 'googlemail.com';
  const same = `${gmail ? name.split('+')[0]!.replace(/\./g, '') : name}@${gmail ? 'gmail.com' : host}`;
  return crypto.createHash('sha256').update(`qrave-person:${same}`).digest('hex').slice(0, 40);
}
export const personRef = (person: string) => db.collection('couponPeople').doc(person);

export interface DinerContext {
  member: boolean;
  previousOrders: number;
  usedByDiner: number;
  emailUnconfirmed?: boolean;
}

/** What the server knows about this diner and this coupon, read fresh each time. */
export async function dinerContext(code: string, uid: string, member: boolean, person: string | null = null, emailUnconfirmed = false): Promise<DinerContext> {
  const [customer, use, known] = await Promise.all([db.collection('customers').doc(uid).get(), useRef(code, uid).get(), person ? personRef(person).get() : null]);
  const c = customer.data() as Partial<CustomerRecord> | undefined;
  const p = known?.data() as { orders?: number; uses?: Record<string, number> } | undefined;
  return {
    member,
    previousOrders: Math.max((c?.orders ?? 0) - (c?.failedOrders ?? 0), p?.orders ?? 0, 0),
    usedByDiner: Math.max((use.data()?.count as number | undefined) ?? 0, p?.uses?.[code] ?? 0),
    ...(emailUnconfirmed ? { emailUnconfirmed } : {}),
  };
}

export async function readCoupon(rawCode: string): Promise<Coupon> {
  const code = normaliseCode(rawCode);
  const snap = await couponRef(code).get();
  if (!snap.exists) throw new HttpsError('not-found', 'No coupon with that code. Check it and try again.');
  return { ...(snap.data() as Coupon), code };
}

/**
 * Works out the discount for a checkout, from the coupon and the diner as they are now (never from
 * anything the phone sent). Throws a message the diner can act on when it does not apply.
 */
export async function discountForCheckout(
  rawCode: string,
  uid: string,
  member: boolean,
  lines: CouponLine[],
  totalBeforePaise: number,
  now: number,
  person: string | null = null,
  unconfirmed = false
): Promise<{ coupon: Coupon; discountPaise: number }> {
  const coupon = await readCoupon(rawCode);
  const ctx = await dinerContext(coupon.code, uid, member, person, unconfirmed);
  const result = evaluateCoupon(coupon, lines, { now, totalBeforePaise, ...ctx });
  if (!result.ok) throw new HttpsError('failed-precondition', result.reason);
  return { coupon, discountPaise: result.discountPaise };
}

/**
 * One coupon, one payment at a time: a diner cannot open two payment windows with the same
 * single-use coupon and pay both. The hold lapses with the payment window.
 */
export async function holdCoupon(code: string, uid: string, orderId: string, expiresAt: number, now: number): Promise<void> {
  const ref = holdRef(code, uid);
  await db.runTransaction(async (tx) => {
    const [holdSnap, couponSnap] = await Promise.all([tx.get(ref), tx.get(couponRef(code))]);
    const hold = holdSnap.data() as { orderId: string; expiresAt: number } | undefined;
    if (hold && hold.orderId !== orderId && hold.expiresAt > now) {
      throw new HttpsError('failed-precondition', 'This coupon is already in another payment. Finish or close that one first.');
    }
    // A coupon with a total limit is reserved here, inside the same transaction, so eight diners pressing Pay
    // together cannot all use a 3-use coupon: open payments count against the limit until they lapse.
    const coupon = couponSnap.data() as (Coupon & { pending?: Record<string, number> }) | undefined;
    if (coupon && coupon.totalLimit != null) {
      const pending = Object.fromEntries(Object.entries(coupon.pending ?? {}).filter(([id, until]) => until > now && id !== orderId));
      if ((coupon.usedCount ?? 0) + Object.keys(pending).length >= coupon.totalLimit) throw new HttpsError('failed-precondition', 'This coupon has been fully used.');
      tx.update(couponRef(code), { pending: { ...pending, [orderId]: expiresAt + COUPON_HOLD_GRACE_MS } });
    }
    tx.set(ref, { orderId, expiresAt: expiresAt + COUPON_HOLD_GRACE_MS, code, uid });
  });
}

/** The payment could not start: free the diner's hold and the coupon's reservation for this order. */
export async function releaseHold(code: string, uid: string, orderId?: string): Promise<void> {
  await holdRef(code, uid).delete();
  if (orderId) await couponRef(code).update({ [`pending.${orderId}`]: FieldValue.delete() }).catch(() => undefined);
}

/** Counts a coupon use when its order is paid. Writes only, so it fits after the payment transaction's reads. */
export function writeCouponUse(tx: Transaction, order: Pick<Order, 'uid' | 'coupon'>, now: number, orderId?: string, holdOwner?: string | null): void {
  const c = order.coupon;
  if (!c || !order.uid) return;
  // The reservation made at checkout turns into a use.
  tx.set(couponRef(c.code), { usedCount: FieldValue.increment(1), discountGivenPaise: FieldValue.increment(c.discountPaise), lastUsedAt: now, ...(orderId ? { pending: { [orderId]: FieldValue.delete() } } : {}) }, { merge: true });
  tx.set(useRef(c.code, order.uid), { code: c.code, uid: order.uid, count: FieldValue.increment(1), lastUsedAt: now }, { merge: true });
  if (c.person) tx.set(personRef(c.person), { uses: { [c.code]: FieldValue.increment(1) }, updatedAt: now }, { merge: true });
  // Only this order's own hold is freed: another open payment holding the coupon keeps it.
  if (holdOwner === undefined || holdOwner === orderId) tx.delete(holdRef(c.code, order.uid));
}

/** Every shop's part of a paid order failed and was refunded: the diner gets their coupon use back, once. */
export async function releaseCouponUse(orderId: string): Promise<boolean> {
  const ref = db.collection('orders').doc(orderId);
  return db.runTransaction(async (tx) => {
    const order = (await tx.get(ref)).data() as Order | undefined;
    const c = order?.coupon;
    if (!order || !c || c.released || order.payment.status !== 'SUCCESS') return false;
    tx.update(ref, { 'coupon.released': true, couponCostPaise: 0 });
    tx.set(couponRef(c.code), { usedCount: FieldValue.increment(-1), discountGivenPaise: FieldValue.increment(-c.discountPaise) }, { merge: true });
    tx.set(useRef(c.code, order.uid), { count: FieldValue.increment(-1) }, { merge: true });
    if (c.person) tx.set(personRef(c.person), { uses: { [c.code]: FieldValue.increment(-1) } }, { merge: true });
    return true;
  });
}

/** A guest who used a coupon and then signs in brings that use along. Safe to run twice: the guest's record goes. */
export async function moveCouponUses(from: string, to: string): Promise<void> {
  const uses = await db.collection('couponUses').where('uid', '==', from).limit(100).get();
  for (const d of uses.docs) {
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(d.ref);
      const u = fresh.data() as { code: string; count?: number; lastUsedAt?: number } | undefined;
      if (!u) return;
      tx.set(useRef(u.code, to), { code: u.code, uid: to, count: FieldValue.increment(u.count ?? 0), lastUsedAt: u.lastUsedAt ?? Date.now() }, { merge: true });
      tx.delete(d.ref);
    });
  }
}
