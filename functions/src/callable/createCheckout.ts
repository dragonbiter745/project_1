import * as crypto from 'crypto';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { Timestamp } from 'firebase-admin/firestore';
import { CreateCheckoutSchema, computeOrderTotals, getIstDateKey, isOpenAt, withDiscount, type GlobalConfig, type Order, type Vendor, type VendorAvailability, type VendorMenu, PICKUP_TABLE_ID } from '@foodcourt/shared';
import { PAYMENT_WINDOW_MS, RAZORPAY_KEY_ID, RAZORPAY_SECRETS, REGION, APP_CHECK_ENFORCE } from '../config';
import { db } from '../db';
import { createOrder, MIN_AMOUNT_PAISE, RazorpayError } from '../lib/razorpay';
import { clientIp, limitLocal, limitShared, requireUid, roleOf } from '../lib/guard';
import { discountForCheckout, holdCoupon, releaseHold } from '../lib/coupons';
import { closeOlderPayments } from '../lib/openPayments';
import { writeCustomerOrder } from '../lib/customers';
import { isVerifiedMember } from './account';
import { readForTickets, retryContention, writeTickets } from '../lib/orders';
import { assertNotCoolingDown } from '../lib/strikes';

const FALLBACK_CONFIG: GlobalConfig = {
  pointsPerRupee: 0.1,
  pointsExpiryDays: 90,
  gstPct: 5,
  taxInclusive: true,
  platformFeePaise: 0,
  flags: { paymentsEnabled: true, loyaltyEnabled: false, maintenance: false },
};

/**
 * Prices, stock and shop status are recomputed here from Firestore; nothing the phone sends about
 * money is trusted. The same (diner, checkoutKey) always maps to the same order, so double taps and
 * retries cannot create a second order or a second payment.
 */
/** A kitchen whose screen has sent no heartbeat for this long is treated as away. Beats come once a minute. */
const KITCHEN_SILENT_MS = 4 * 60_000;

/** Every refusal is logged with its reason (no personal data), so a failed Pay press can be explained from the logs. */
const logRefusals = <T>(fn: (req: CallableRequest) => Promise<T>) => async (req: CallableRequest): Promise<T> => {
  try {
    return await fn(req);
  } catch (err) {
    if (err instanceof HttpsError) logger.warn('Checkout refused', { code: err.code, reason: err.message });
    throw err;
  }
};

/** A just-paid cart pressed again within this long is shown its paid order instead of being charged again. */
const REPEAT_GUARD_MS = 5 * 60_000;

/** What the app needs to open (or skip) the payment window for an order that already exists. */
function respond(orderId: string, o: Order) {
  // An attempt that closed without payment can never be paid: the app must start a new one (a new key).
  if (o.status === 'FAILED' || o.status === 'EXPIRED' || o.status === 'CANCELLED') throw new HttpsError('aborted', 'That payment attempt has closed. Tap Pay to start again.');
  return {
    orderId,
    status: o.status,
    razorpayOrderId: o.payment.rzpOrderId ?? null,
    razorpayKeyId: RAZORPAY_KEY_ID.value(),
    totalPaise: o.totals.totalPaise,
    expiresAt: o.expiresAt ?? null,
  };
}

/** The first of two simultaneous checkouts is creating the Razorpay order: wait (briefly) for its id. */
async function awaitFirstCheckout(orderRef: FirebaseFirestore.DocumentReference, orderId: string) {
  for (let i = 0; i < 16; i++) {
    const o = (await orderRef.get()).data() as Order | undefined;
    if (o && (o.payment.rzpOrderId || o.status !== 'PENDING_PAYMENT')) return respond(orderId, o);
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new HttpsError('aborted', 'Your order is still being set up. Tap Pay again in a moment.');
}

/** The same diner, session, dishes, quantities, notes and coupon always give the same fingerprint, in any order. */
export function cartFingerprint(
  uid: string,
  sessionId: string,
  lines: Array<{
    vendorId: string;
    itemId: string;
    qty: number;
    note?: string;
  }>,
  couponCode?: string | null,
): string {
  const cart = lines.map((l) => `${l.vendorId}|${l.itemId}|${l.qty}|${l.note ?? ''}`).sort();
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([uid, sessionId, cart, (couponCode ?? '').trim().toUpperCase()]))
    .digest('hex')
    .slice(0, 40);
}

/** Frees the cart only if this attempt still holds it; a newer attempt's lock is left alone. */
async function releaseCartLock(lockRef: FirebaseFirestore.DocumentReference, orderId: string): Promise<void> {
  await db
    .runTransaction(async (tx) => {
      if ((await tx.get(lockRef)).data()?.orderId === orderId) tx.delete(lockRef);
    })
    .catch(() => undefined);
}

export const createCheckout = onCall(
  {
    region: REGION,
    enforceAppCheck: APP_CHECK_ENFORCE,
    secrets: RAZORPAY_SECRETS,
    maxInstances: 100,
    concurrency: 80,
    timeoutSeconds: 30,
    memory: '512MiB',
  },
  logRefusals(async (req) => {
    const uid = requireUid(req);
    // A campus shares a few public addresses, so this stays generous: peak lunch is a few orders a second court-wide.
    limitLocal(`ip:${clientIp(req)}:checkout`, 300, 60);

    const parsed = CreateCheckoutSchema.safeParse(req.data);
    if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid order.');
    const { sessionId, checkoutKey, items, customerPhone, couponCode, allowRepeat, source, paymentMethod, customerName } = parsed.data;
    const isCounter = source === 'counter';

    if (isCounter) {
      const { role, vendorId: staffVendorId } = roleOf(req);
      const targetVendorId = items[0]?.vendorId;
      const isShopStaff = role === 'master' || ((role === 'vendorAdmin' || role === 'vendorStaff') && staffVendorId === targetVendorId);
      if (!isShopStaff) {
        throw new HttpsError('permission-denied', 'Only authenticated staff of that shop can create orders with source "counter".');
      }
      if (!items.every((i) => i.vendorId === targetVendorId)) {
        throw new HttpsError('invalid-argument', 'Counter orders can only contain items from your own shop.');
      }
    }

    const orderId = 'o' + crypto.createHash('sha256').update(`${uid}:${checkoutKey}`).digest('hex').slice(0, 24);
    const orderRef = db.collection('orders').doc(orderId);
    const [sessionSnap, configSnap, existingSnap] = await Promise.all([
      sessionId ? db.collection('sessions').doc(sessionId).get() : Promise.resolve(null),
      db.collection('config').doc('global').get(),
      orderRef.get(),
    ]);

    // A retry of an order that already exists is answered first: it creates nothing, so it must not spend the allowance below.
    if (existingSnap.exists) return respond(orderId, existingSnap.data() as Order);

    // A diner places one or two orders; six new ones in ten minutes is generous, and each can create a gateway order.
    if (!isCounter) {
      // A guest uid is free to make, so new orders are also capped per address (generous: a campus shares a few).
      limitLocal(`ip:${clientIp(req)}:new-checkout`, 120, 60);
      await limitShared(`checkout:${uid}`, 6, 600);
    }

    const now = Date.now();
    const member = isVerifiedMember(req);
    const config = (configSnap.exists ? configSnap.data() : FALLBACK_CONFIG) as GlobalConfig;
    if (config.flags.maintenance) throw new HttpsError('unavailable', 'Ordering is paused for a few minutes. Please try again shortly.');

    let tableId: string;
    let tableLabel: string;
    let displayName: string;
    let effectiveSessionId: string;

    if (isCounter) {
      tableId = 'counter';
      tableLabel = 'Counter';
      displayName = customerName ? customerName : customerPhone ? customerPhone : 'Counter';
      effectiveSessionId = sessionId || `counter_${items[0]!.vendorId}_${now}`;
    } else {
      if (!sessionId) throw new HttpsError('invalid-argument', 'Session ID is required.');
      const session = sessionSnap?.data();
      const pickup = session?.tableId === PICKUP_TABLE_ID;
      if (!session || session.uid !== uid || (session.expiresAt as number) < now) {
        throw new HttpsError('failed-precondition', pickup ? 'Your order session ended. Refresh the page and try again.' : 'Your table session ended. Scan the QR on your table again.');
      }
      // A table session is only as good as the QR it came from: a table switched off, or whose QR was
      // replaced (a printed code that leaked), stops taking orders from sessions opened with the old code.
      if (!pickup) {
        const table = (await db.collection('tables').doc(session.tableId as string).get()).data() as { active?: boolean; qrToken?: string } | undefined;
        const qrMatches = session.qrToken == null || table?.qrToken === session.qrToken;
        if (!table?.active || !qrMatches) throw new HttpsError('failed-precondition', 'Your table session ended. Scan the QR on your table again.');
      }
      tableId = session.tableId as string;
      tableLabel = session.tableLabel as string;
      displayName = session.displayName as string;
      effectiveSessionId = sessionId;
      // Pickup orders come from people who are not at a table yet, signed in or not: paid up front only.
      if (pickup && !config.flags.paymentsEnabled) throw new HttpsError('failed-precondition', 'Online orders are paused right now. Please order at the shop counter.');
    }

    // Read every shop's menu, stock and status in parallel.
    const vendorIds = [...new Set(items.map((i) => i.vendorId))];
    const docs = await Promise.all(vendorIds.flatMap((v) => [db.collection('menus').doc(v).get(), db.collection('availability').doc(v).get(), db.collection('vendors').doc(v).get(), db.collection('presence').doc(v).get()]));
    const verified = items.map((line) => {
      const k = vendorIds.indexOf(line.vendorId) * 4;
      const menu = docs[k]!.data() as VendorMenu | undefined;
      const stock = docs[k + 1]!.data() as VendorAvailability | undefined;
      const vendor = docs[k + 2]!.data() as Vendor | undefined;
      if (!menu || !vendor || vendor.status !== 'active') throw new HttpsError('failed-precondition', 'One of the shops in your cart is closed right now.');
      const paused = !vendor.acceptingOrders || (vendor.pausedUntil && Date.parse(vendor.pausedUntil) > now);
      if (paused) throw new HttpsError('failed-precondition', `${vendor.name} is not taking orders right now.`);
      // Outside its hours nobody is in the kitchen: taking the money would only mean a timeout and a refund.
      if (!isOpenAt(vendor.hours, new Date(now))) throw new HttpsError('failed-precondition', `${vendor.name} is closed right now. It opens at ${vendor.hours.open}.`);
      // The kitchen's screen has gone quiet (tablet asleep, Wi-Fi down, logged out): nobody would see the ticket,
      // so the diner would pay, wait three minutes and be refunded. Shops that never ran a screen are not checked,
      // and nothing is checked until the manager switches it on (kitchens that do not keep the screen open yet).
      const beat = docs[k + 3]!.data()?.at as { toMillis?: () => number } | undefined;
      if (config.flags.kitchenScreenRequired && beat?.toMillis && now - beat.toMillis() > KITCHEN_SILENT_MS) throw new HttpsError('failed-precondition', `${vendor.name} is not taking orders right now. Please try again in a few minutes.`);
      const category = menu.categories.find((c) => c.items.some((i) => i.id === line.itemId));
      const item = category?.items.find((i) => i.id === line.itemId);
      if (!category || !item) throw new HttpsError('not-found', `"${line.name}" is no longer on the menu.`);
      if (stock?.unavailable?.[item.id]) throw new HttpsError('failed-precondition', `"${item.name}" just sold out. Please update your cart.`);
      return {
        itemId: item.id,
        vendorId: line.vendorId,
        categoryId: category.id,
        name: item.name,
        pricePaise: item.pricePaise,
        veg: item.veg,
        qty: line.qty,
        ...(line.note ? { note: line.note } : {}),
      };
    });

    const fullTotals = computeOrderTotals({ items: verified, config, channel: isCounter ? 'counter' : 'app' });
    if (fullTotals.totalPaise < 100) throw new HttpsError('invalid-argument', 'That order is too small.');

    if (isCounter) {
      const method = paymentMethod ?? 'cash';
      const base = {
        sessionId: effectiveSessionId,
        uid,
        tableId,
        tableLabel,
        displayName,
        dateKey: getIstDateKey(),
        items: verified,
        totals: fullTotals,
        checkoutKey,
        createdAt: now,
        commissionTerms: Object.fromEntries(
          vendorIds.map((v, i) => {
            const shop = docs[i * 4 + 2]!.data() as Vendor;
            return [v, { feePct: shop.feePct ?? 0, perOrderFeePaise: shop.perOrderFeePaise ?? 0 }];
          })
        ),
        source: 'counter' as const,
        paymentMethod: method,
        createdBy: uid,
        vendorId: items[0]!.vendorId,
      };

      await retryContention(() =>
        db.runTransaction(async (tx) => {
          const fresh = await tx.get(orderRef);
          if (fresh.exists) return;
          const reads = await readForTickets(tx, orderId, base);
          tx.set(orderRef, {
            ...base,
            status: 'PAID',
            payment: {
              status: 'SUCCESS',
              mode: 'COUNTER',
              method,
              paidAt: now,
            },
            ...(customerPhone ? { customerPhone } : {}),
          });
          writeTickets(tx, orderId, base, reads, now, 'COUNTER');
        })
      );

      return {
        orderId,
        status: 'PAID',
        razorpayOrderId: null,
        razorpayKeyId: null,
        totalPaise: fullTotals.totalPaise,
        expiresAt: null,
      };
    }

    // One order at a time per diner, session and cart. A second Pay press for the same cart (a new key after
    // a failed attempt, a reload, a second tab) gets the order that is already open, with the same Razorpay
    // order, and Razorpay takes only one successful payment per order: the same cart cannot be charged twice.
    const lockRef = db.collection('checkoutLocks').doc(cartFingerprint(uid, effectiveSessionId, verified, couponCode));
    const prior = await db.runTransaction(async (tx) => {
      const lock = (await tx.get(lockRef)).data() as { orderId: string; createdAt: number } | undefined;
      if (lock && lock.orderId !== orderId) {
        const prev = (await tx.get(db.collection('orders').doc(lock.orderId))).data() as Order | undefined;
        // The first press is still creating its order: wait for it rather than race it.
        if (!prev && now - lock.createdAt < 30_000) return { id: lock.orderId, paid: false };
        if (prev?.status === 'PENDING_PAYMENT' && prev.payment.mode === 'ONLINE' && (prev.expiresAt ?? 0) > now + 60_000) return { id: lock.orderId, paid: false };
        // Paid moments ago (typically the page reloaded on the way back from the UPI app, so the diner never saw
        // it succeed): show them that order instead of charging again, unless they say they want a second one.
        if (prev?.status === 'PAID' && prev.payment.mode === 'ONLINE' && !allowRepeat && now - Math.max(prev.payment.paidAt ?? 0, prev.createdAt) < REPEAT_GUARD_MS) return { id: lock.orderId, paid: true };
      }
      tx.set(lockRef, {
        orderId,
        uid,
        sessionId,
        createdAt: now,
        expireAt: Timestamp.fromMillis(now + PAYMENT_WINDOW_MS + 86_400_000),
      });
      return null;
    });
    if (prior?.paid)
      return {
        ...respond(prior.id, (await db.collection('orders').doc(prior.id).get()).data() as Order),
        alreadyPaid: true,
      };
    if (prior) return awaitFirstCheckout(db.collection('orders').doc(prior.id), prior.id);

    try {
      // Only a brand-new online payment waits out a cooldown; the open order for this cart was answered above.
      if (config.flags.paymentsEnabled) await assertNotCoolingDown(uid, now);
      // One open payment per diner: the previous cart's payment is closed before this one opens. If its money had
      // already arrived, show that order instead of charging again (unless the diner asked for a second one).
      const paidBefore = await closeOlderPayments(uid, orderId, now);
      if (paidBefore && !allowRepeat) {
        await releaseCartLock(lockRef, orderId);
        return { ...respond(paidBefore, (await db.collection('orders').doc(paidBefore).get()).data() as Order), alreadyPaid: true };
      }
      // Coupons are paid by the court and only work online: at the counter the shop holds the cash.
      let coupon: {
        code: string;
        title: string;
        discountPaise: number;
      } | null = null;
      if (couponCode) {
        if (!config.flags.paymentsEnabled) throw new HttpsError('failed-precondition', 'Coupons work with online payment, which is off right now. Remove the coupon to order.');
        const found = await discountForCheckout(couponCode, uid, member, verified, fullTotals.totalPaise, now);
        coupon = {
          code: found.coupon.code,
          title: found.coupon.title,
          discountPaise: found.discountPaise,
        };
      }
      const totals = withDiscount(fullTotals, coupon?.discountPaise ?? 0);

      const base = {
        sessionId: effectiveSessionId,
        uid,
        tableId,
        tableLabel,
        displayName,
        source: 'app' as const,
        dateKey: getIstDateKey(),
        items: verified,
        totals,
        checkoutKey,
        createdAt: now,
        // Each shop's commission as it stood when the diner ordered: a rate changed while the payment is
        // open applies to the next order, never to this one.
        commissionTerms: Object.fromEntries(
          vendorIds.map((v, i) => {
            const shop = docs[i * 4 + 2]!.data() as Vendor;
            return [v, { feePct: shop.feePct ?? 0, perOrderFeePaise: shop.perOrderFeePaise ?? 0 }];
          })
        ),
        ...(coupon ? { coupon, couponCostPaise: coupon.discountPaise } : {}),
      };

      // Pay at the counter: the order is confirmed and goes to the kitchens straight away.
      if (!config.flags.paymentsEnabled) {
        // Nothing is paid here to slow a prankster down, so each session and each table gets a small allowance
        // (a table of six ordering twice each fits well inside it). Retries of the same order never reach this line.
        await limitShared(`counter:session:${sessionId}`, 3, 900);
        await limitShared(`counter:table:${tableId}`, 30, 900);
        await retryContention(() =>
          db.runTransaction(async (tx) => {
            const fresh = await tx.get(orderRef);
            if (fresh.exists) return;
            const reads = await readForTickets(tx, orderId, base);
            tx.set(orderRef, {
              ...base,
              status: 'PAID',
              payment: { status: 'PENDING', mode: 'COUNTER' },
            });
            writeTickets(tx, orderId, base, reads, now, 'COUNTER');
            writeCustomerOrder(tx, base, now);
          }),
        );
        return {
          orderId,
          status: 'PAID',
          razorpayOrderId: null,
          razorpayKeyId: null,
          totalPaise: totals.totalPaise,
          expiresAt: null,
        };
      }

      if (totals.totalPaise < MIN_AMOUNT_PAISE) throw new HttpsError('failed-precondition', 'Online payment needs a total of at least ₹1. Pay at the counter instead.');
      const expiresAt = now + PAYMENT_WINDOW_MS;
      if (coupon) await holdCoupon(coupon.code, uid, orderId, expiresAt, now);
      try {
        await orderRef.create({
          ...base,
          status: 'PENDING_PAYMENT',
          payment: { status: 'PENDING', mode: 'ONLINE' },
          ...(customerPhone ? { customerPhone } : {}),
          expiresAt,
        });
      } catch (err) {
        if ((err as { code?: number }).code !== 6) throw err; // 6 = ALREADY_EXISTS
        // A double tap (or a network retry) raced the first request: wait for it and hand back the same order.
        return awaitFirstCheckout(orderRef, orderId);
      }

      try {
        // Amount is the server-recomputed total in integer paise; Razorpay takes paise as-is.
        const rzp = await createOrder({
          orderId,
          amountPaise: totals.totalPaise,
        });
        if (!rzp.id) throw new RazorpayError(502, 'No order id returned');
        await orderRef.update({ 'payment.rzpOrderId': rzp.id });
        return {
          orderId,
          status: 'PENDING_PAYMENT',
          razorpayOrderId: rzp.id,
          razorpayKeyId: RAZORPAY_KEY_ID.value(),
          totalPaise: totals.totalPaise,
          expiresAt,
        };
      } catch (err) {
        logger.error('Razorpay order creation failed', {
          orderId,
          err: (err as Error).message,
        });
        await orderRef.update({
          status: 'FAILED',
          'payment.status': 'FAILED',
          updatedAt: Date.now(),
        });
        if (coupon) await releaseHold(coupon.code, uid, orderId);
        // No Razorpay order exists, so no payment window ever opened for this attempt.
        throw new HttpsError('unavailable', 'Payments are not responding right now. Please try again in a moment.');
      }
    } catch (err) {
      // This attempt will never be payable: free the cart so the next Pay press starts clean instead of waiting on it.
      await releaseCartLock(lockRef, orderId);
      throw err;
    }
  }),
);
