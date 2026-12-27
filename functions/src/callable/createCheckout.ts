import * as crypto from 'crypto';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { Timestamp } from 'firebase-admin/firestore';
import { CreateCheckoutSchema, computeOrderTotals, getIstDateKey, isOpenAt, nextOpening, withDiscount, type GlobalConfig, type Order, type Vendor, type VendorAvailability, type VendorMenu, PICKUP_TABLE_ID } from '@foodcourt/shared';
import { PAYMENT_WINDOW_MS, RAZORPAY_KEY_ID, RAZORPAY_SECRETS, REGION, APP_CHECK_ENFORCE } from '../config';
import { db } from '../db';
import { createOrder, MIN_AMOUNT_PAISE, RazorpayError } from '../lib/razorpay';
import { RUNNERS, clientIp, levelOf, limitLocal, limitShared, requireUid, roleOf } from '../lib/guard';
import { assertNotBlocked } from '../lib/blocks';
import { discountForCheckout, holdCoupon, personOf, releaseHold } from '../lib/coupons';
import { closeOlderPayments } from '../lib/openPayments';
import { emailUnconfirmed, isVerifiedMember } from './account';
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

const MAX_ORDER_PAISE = 500_000;
const MAX_PORTIONS = 60;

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

/**
 * An order opened minutes ago and not paid yet: its dishes and shops are checked again before the payment window
 * opens. If one sold out or a shop closed, the order is closed instead of taking money that would only go back.
 */
async function resume(orderId: string, o: Order, uid: string) {
  if (o.status === 'PENDING_PAYMENT' && o.source !== 'counter') {
    const now = Date.now();
    try {
      const config = (await db.collection('config').doc('global').get()).data() as GlobalConfig | undefined;
      verifyLines(o.items, await readShops(o.items), { isCounter: false, screenRequired: Boolean(config?.flags.kitchenScreenRequired), now });
    } catch (err) {
      const paid = await closeOlderPayments(uid, 'none', now);
      if (paid === orderId) return respond(orderId, (await db.collection('orders').doc(orderId).get()).data() as Order);
      throw err;
    }
  }
  return respond(orderId, o);
}

type Line = { itemId: string; vendorId: string; name: string; qty: number; note?: string | null };
type Shops = Map<string, FirebaseFirestore.DocumentSnapshot[]>;

/** Every shop's menu, stock, profile and screen heartbeat, in parallel. */
async function readShops(items: Array<Pick<Line, 'vendorId'>>): Promise<Shops> {
  const ids = [...new Set(items.map((i) => i.vendorId))];
  const docs = await Promise.all(ids.map((v) => Promise.all([db.collection('menus').doc(v).get(), db.collection('availability').doc(v).get(), db.collection('vendors').doc(v).get(), db.collection('presence').doc(v).get()])));
  return new Map(ids.map((v, i) => [v, docs[i]!]));
}

/**
 * The cart priced and checked against the shops as they are now. A refusal carries every dish that cannot be had
 * (`details.unavailable`), so the cart marks them all at once instead of failing on them one by one.
 */
function verifyLines(items: Line[], shops: Shops, o: { isCounter: boolean; screenRequired: boolean; now: number }) {
  const refuse = (vendorId: string, message: string) => new HttpsError('failed-precondition', message, { shop: vendorId });
  const gone: Array<{ vendorId: string; itemId: string; name: string }> = [];
  const verified = items.map((line) => {
    const [menuDoc, stockDoc, vendorDoc, presence] = shops.get(line.vendorId)!;
    const menu = menuDoc!.data() as VendorMenu | undefined;
    const stock = stockDoc!.data() as VendorAvailability | undefined;
    const vendor = vendorDoc!.data() as Vendor | undefined;
    if (!menu || !vendor || vendor.status !== 'active') throw refuse(line.vendorId, 'One of the shops in your cart is closed right now.');
    const paused = !vendor.acceptingOrders || (vendor.pausedUntil && Date.parse(vendor.pausedUntil) > o.now);
    if (o.isCounter && vendor.managerHold) throw refuse(line.vendorId, 'The court manager has closed this shop. Ask the manager to reopen it.');
    if (paused && !o.isCounter) throw refuse(line.vendorId, `${vendor.name} is not taking orders right now.`);
    // Outside its hours nobody is in the kitchen: taking the money would only mean a timeout and a refund.
    if (!o.isCounter && !isOpenAt(vendor.hours, new Date(o.now))) {
      const opens = nextOpening(vendor.hours, new Date(o.now));
      throw refuse(line.vendorId, `${vendor.name} is closed right now.${opens ? ` It opens ${opens}.` : ''}`);
    }
    // The kitchen's screen has gone quiet (tablet asleep, Wi-Fi down, logged out): nobody would see the ticket,
    // so the diner would pay, wait three minutes and be refunded. Shops that never ran a screen are not checked,
    // and nothing is checked until the manager switches it on (kitchens that do not keep the screen open yet).
    const beat = presence!.data()?.at as { toMillis?: () => number } | undefined;
    if (!o.isCounter && o.screenRequired && beat?.toMillis && o.now - beat.toMillis() > KITCHEN_SILENT_MS) throw refuse(line.vendorId, `${vendor.name} is not taking orders right now. Please try again in a few minutes.`);
    const category = menu.categories.find((c) => c.items.some((i) => i.id === line.itemId));
    const item = category?.items.find((i) => i.id === line.itemId);
    if (!category || !item || stock?.unavailable?.[item.id]) {
      gone.push({ vendorId: line.vendorId, itemId: line.itemId, name: item?.name ?? line.name });
      return null;
    }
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
  if (gone.length) {
    const names = [...new Set(gone.map((g) => g.name))];
    throw new HttpsError('failed-precondition', `${names.length === 1 ? `"${names[0]}" is` : `${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''} are`} sold out. Take ${names.length === 1 ? 'it' : 'them'} out of the cart to go on.`, { unavailable: gone.map(({ vendorId, itemId }) => ({ vendorId, itemId })) });
  }
  return verified.filter((v): v is NonNullable<typeof v> => v !== null);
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
      const isShopStaff = (levelOf(req) !== null && RUNNERS.includes(levelOf(req)!)) || ((role === 'vendorAdmin' || role === 'vendorStaff') && staffVendorId === targetVendorId);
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
    if (existingSnap.exists) return resume(orderId, existingSnap.data() as Order, uid);

    // Changing the cart and pressing Pay again opens a new order each time, so this leaves room for that.
    if (!isCounter) {
      // A guest uid is free to make, so new orders are also capped per address (generous: a campus shares a few).
      limitLocal(`ip:${clientIp(req)}:new-checkout`, 120, 60);
      await limitShared(`checkout:${uid}`, 20, 600);
    }

    const now = Date.now();
    const member = isVerifiedMember(req);
    const person = personOf(req);
    if (!isCounter) await assertNotBlocked(uid, customerPhone, person);
    const config = (configSnap.exists ? configSnap.data() : FALLBACK_CONFIG) as GlobalConfig;
    // Pausing diners' orders (one shop or the whole court) never closes a shop's own till.
    if (config.flags.maintenance && !isCounter) throw new HttpsError('unavailable', 'Ordering is paused for a few minutes. Please try again shortly.');

    let tableId: string;
    let tableLabel: string;
    let displayName: string;
    let effectiveSessionId: string;

    if (isCounter) {
      tableId = 'counter';
      tableLabel = 'Counter';
      // Never the phone number: the name is on the open board and on the bill.
      displayName = customerName || 'Counter';
      effectiveSessionId = sessionId || `counter_${items[0]!.vendorId}_${now}`;
    } else {
      if (!sessionId) throw new HttpsError('invalid-argument', 'Session ID is required.');
      const session = sessionSnap?.data();
      if (!session || session.uid !== uid || session.tableId !== PICKUP_TABLE_ID || (session.expiresAt as number) < now) {
        throw new HttpsError('failed-precondition', 'Your order session ended. Refresh the page and try again.');
      }
      tableId = session.tableId as string;
      tableLabel = session.tableLabel as string;
      displayName = session.displayName as string;
      effectiveSessionId = sessionId;
      // Online orders are paid up front only: nobody is standing at the counter yet.
      if (!config.flags.paymentsEnabled) throw new HttpsError('failed-precondition', 'Online orders are paused right now. Please order at the shop counter.');
    }

    const vendorIds = [...new Set(items.map((i) => i.vendorId))];
    const shops = await readShops(items);
    const verified = verifyLines(items, shops, { isCounter, screenRequired: Boolean(config.flags.kitchenScreenRequired), now });

    const fullTotals = computeOrderTotals({ items: verified, config, channel: isCounter ? 'counter' : 'app' });
    if (fullTotals.totalPaise < 100) throw new HttpsError('invalid-argument', 'That order is too small.');
    // One order cannot swamp a small counter. Big orders are welcome in person, where the shop can say yes first.
    if (!isCounter) {
      const max = config.maxOrderPaise ?? MAX_ORDER_PAISE;
      const portions = verified.reduce((n, i) => n + i.qty, 0);
      if (fullTotals.totalPaise > max) throw new HttpsError('failed-precondition', `One online order can come to at most ₹${Math.floor(max / 100).toLocaleString('en-IN')}. For more, talk to the shop at the counter.`);
      if (portions > MAX_PORTIONS) throw new HttpsError('failed-precondition', `One online order can have at most ${MAX_PORTIONS} portions. For more, talk to the shop at the counter.`);
    }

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
          vendorIds.map((v) => {
            const shop = shops.get(v)![2]!.data() as Vendor;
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
    if (prior) {
      const open = (await db.collection('orders').doc(prior.id).get()).data() as Order | undefined;
      if (open?.payment.rzpOrderId) return resume(prior.id, open, uid);
      return awaitFirstCheckout(db.collection('orders').doc(prior.id), prior.id);
    }

    try {
      // Only a brand-new online payment waits out a cooldown; the open order for this cart was answered above.
      await assertNotCoolingDown(uid, now);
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
        person?: string;
      } | null = null;
      if (couponCode) {
        const found = await discountForCheckout(couponCode, uid, member, verified, fullTotals.totalPaise, now, person, emailUnconfirmed(req));
        coupon = {
          ...(person ? { person } : {}),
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
          vendorIds.map((v) => {
            const shop = shops.get(v)![2]!.data() as Vendor;
            return [v, { feePct: shop.feePct ?? 0, perOrderFeePaise: shop.perOrderFeePaise ?? 0 }];
          })
        ),
        ...(coupon ? { coupon, couponCostPaise: coupon.discountPaise } : {}),
      };

      if (totals.totalPaise < MIN_AMOUNT_PAISE) throw new HttpsError('failed-precondition', 'Online payment needs a total of at least ₹1. Order it at the shop counter instead.');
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
