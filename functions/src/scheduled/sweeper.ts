import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions/v2';
import { acceptDeadline, canTransitionOrder, canTransitionSubOrder, getIstDateKey, type Order, type SubOrder, type Vendor, type VendorAvailability } from '@foodcourt/shared';
import { sendTicketPush } from '../triggers/notify';
import { DEFAULT_ACCEPT_SLA_SEC, RAZORPAY_SECRETS, REGION } from '../config';
import { db } from '../db';
import { getCapturedPayment } from '../lib/razorpay';
import { isOnlineOrder, syncParentStatus } from '../lib/orders';
import { settleCapture, sweepLateRefunds } from '../lib/payments';
import { refundOwed, sweepRefunds } from '../lib/refunds';
import { nextStrikes, strikesRef, type Strikes } from '../lib/strikes';
import { holdRef as couponHoldRef } from '../lib/coupons';
import { FieldValue } from 'firebase-admin/firestore';

// Shops' accept deadlines change rarely, so a minute-by-minute sweep must not re-read every shop each time.
const SLA_TTL_MS = 10 * 60_000;
let slaCache: { at: number; map: Map<string, number> } | null = null;

async function acceptDeadlines(now: number): Promise<Map<string, number>> {
  if (slaCache && now >= slaCache.at && now - slaCache.at < SLA_TTL_MS) return slaCache.map;
  const vendors = await db.collection('vendors').get();
  const map = new Map(vendors.docs.map((d) => [d.id, (d.data() as Vendor).acceptSlaSec || DEFAULT_ACCEPT_SLA_SEC]));
  slaCache = { at: now, map };
  return map;
}

/** A diner whose order has waited this long is told, once, that the shop has not answered yet. */
const SLOW_NOTICE_MS = 100_000;

/** Tickets no kitchen accepted in time become TIMED_OUT (the refund trigger then pays the diner back). */
export async function timeOutUnaccepted(now = Date.now()): Promise<number> {
  // With nothing waiting this is a single query; the shops are read only once a ticket is overdue.
  const shortest = Math.min(SLOW_NOTICE_MS, ...[...(slaCache?.map.values() ?? [])].map((s) => s * 1000));
  const stale = await db.collection('subOrders').where('status', '==', 'NEW').where('ts.placed', '<', now - shortest).limit(300).get();
  if (stale.empty) return 0;
  const sla = await acceptDeadlines(now);
  let n = 0;
  const parents = new Set<string>();
  const timedOutShops = new Set<string>();
  for (const doc of stale.docs) {
    const placed = doc.data() as SubOrder;
    // Rung up by the shop itself: the customer is at the till and the shop holds the money, so it never times out.
    if (placed.source === 'counter') continue;
    if (now < acceptDeadline(placed, sla.get(placed.vendorId))) {
      const waited = now - Math.max(placed.ts.placed, placed.reopenedAt ?? 0);
      if (waited >= SLOW_NOTICE_MS && !placed.slowNoticeAt) await tellSlow(doc, now).catch((err) => logger.warn('Slow notice failed', { subOrderId: doc.id, err: (err as Error).message }));
      continue;
    }
    try {
      const timedOut = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        const t = fresh.data() as SubOrder | undefined;
        if (!t || !canTransitionSubOrder(t.status, 'TIMED_OUT')) return false;
        if (now < acceptDeadline(t, sla.get(t.vendorId))) return false;
        // The refund owed is written with the timeout itself, so it exists even if no trigger ever runs.
        tx.update(doc.ref, { status: 'TIMED_OUT', 'ts.timedOut': now, updatedAt: now, refund: refundOwed(t.paymentMode, now) });
        return true;
      });
      if (timedOut) {
        n++;
        parents.add(placed.orderId);
        timedOutShops.add(placed.vendorId);
      }
    } catch (err) {
      // One ticket that cannot be timed out must not stop the others (or the rest of the sweep).
      logger.error('Sweeper step failed', { step: 'timeout-ticket', subOrderId: doc.id, err: (err as Error).message });
    }
  }
  for (const id of parents) {
    await syncParentStatus(id).catch((err) => logger.error('Sweeper step failed', { step: 'sync-parent', orderId: id, err: (err as Error).message }));
  }
  for (const vendorId of timedOutShops) {
    await pauseIfUnattended(vendorId, now).catch((err) => logger.error('Sweeper step failed', { step: 'auto-pause', vendorId, err: (err as Error).message }));
  }
  return n;
}

/** Marks the ticket first, so a sweep that overlaps this one never buzzes the diner twice. */
async function tellSlow(doc: FirebaseFirestore.QueryDocumentSnapshot, now: number): Promise<void> {
  const t = await db.runTransaction(async (tx) => {
    const fresh = (await tx.get(doc.ref)).data() as SubOrder | undefined;
    if (!fresh || fresh.status !== 'NEW' || fresh.slowNoticeAt) return null;
    tx.update(doc.ref, { slowNoticeAt: now });
    return fresh;
  });
  if (t) await sendTicketPush(doc.id, t, { title: `${t.vendorName || 'The shop'} has not answered yet`, body: `Token ${t.token}. If they don't accept soon, you get your money back by itself.` });
}

/** Timed pauses end here, so a shop reopens even when its tablet is asleep. A manager's closure has no end time. */
export async function endTimedPauses(now = Date.now()): Promise<number> {
  const due = await db.collection('vendors').where('pausedUntil', '>', '').where('pausedUntil', '<=', new Date(now).toISOString()).limit(50).get();
  let n = 0;
  for (const doc of due.docs) {
    const resumed = await db.runTransaction(async (tx) => {
      const v = (await tx.get(doc.ref)).data() as Vendor | undefined;
      if (!v || v.managerHold || v.acceptingOrders || !v.pausedUntil || Date.parse(v.pausedUntil) > now) return false;
      tx.update(doc.ref, { acceptingOrders: true, pausedUntil: null, pausedBy: null, pauseReason: null, updatedAt: now });
      return true;
    });
    if (resumed) n++;
  }
  return n;
}

/** Dishes marked "sold out today" go back on sale for the new day. */
export async function clearSoldOutToday(now = Date.now()): Promise<number> {
  const shops = await db.collection('availability').limit(200).get();
  let n = 0;
  for (const doc of shops.docs) {
    n += await db.runTransaction(async (tx) => {
      const d = (await tx.get(doc.ref)).data() as VendorAvailability | undefined;
      const back = Object.keys(d?.today ?? {});
      if (!d || back.length === 0) return 0;
      const unavailable = { ...d.unavailable };
      for (const id of back) delete unavailable[id];
      tx.update(doc.ref, { unavailable, today: {}, updatedAt: now });
      return back.length;
    });
  }
  return n;
}

/**
 * Two tickets in a row that nobody accepted means nobody is watching this kitchen. Every further diner
 * would pay, wait three minutes and be refunded, so the shop is paused and the court manager is told.
 * The kitchen resumes it with one tap when someone is back at the screen.
 */
export async function pauseIfUnattended(vendorId: string, now = Date.now()): Promise<boolean> {
  const latest = await db.collection('subOrders').where('vendorId', '==', vendorId).where('dateKey', '==', getIstDateKey(new Date(now))).orderBy('ts.placed', 'desc').limit(2).get();
  if (latest.size < 2 || !latest.docs.every((d) => (d.data() as SubOrder).status === 'TIMED_OUT')) return false;
  // Both from one person: that is one diner's test or prank, not proof the kitchen is empty.
  const people = latest.docs.map((d) => (d.data() as SubOrder).uid);
  if (people[0] && people[0] === people[1]) return false;
  const ref = db.collection('vendors').doc(vendorId);
  const paused = await db.runTransaction(async (tx) => {
    const v = (await tx.get(ref)).data() as Vendor | undefined;
    if (!v || !v.acceptingOrders) return null;
    tx.update(ref, { acceptingOrders: false, pausedUntil: null, pausedBy: 'auto', pauseReason: 'Two orders in a row were not accepted in time', autoPausedAt: now, updatedAt: now });
    tx.set(db.collection('issues').doc(`autopause_${vendorId}_${now}`), {
      orderId: null,
      subOrderId: null,
      vendorId,
      reason: 'shop_unattended',
      text: `${v.name} was paused automatically: its last two orders were not accepted in time (both diners are being refunded). Check the kitchen screen, then resume the shop from the kitchen display.`,
      uid: null,
      status: 'open',
      createdAt: now,
    });
    return v.name;
  });
  if (paused) logger.error('Shop auto-paused', { vendorId, name: paused });
  return Boolean(paused);
}

// An unpaid order is checked with Razorpay at these ages (whole minutes) and then every sweep once it is
// older than the last one: about eight calls instead of one per minute for orders nobody pays for. The
// payment window is 20 minutes, the order is expired here once it is 5 minutes past that (Razorpay orders never expire by themselves), and the age fallback applies from 26.
const CHECK_AT_MIN = new Set([2, 3, 5, 8, 12, 16, 21, 26]);
const CHECK_EVERY_AFTER_MIN = 26;
const PAGE = 500;
const SWEEP_BUDGET_MS = 75_000;
// When Razorpay keeps failing (rate limit, outage) asking it about more orders only adds load: stop the pass.
const GATEWAY_FAILURES_TO_STOP = 20;
// An order this far past its payment window is expired even if Razorpay cannot be asked: the expired-order
// recheck and the nightly reconcile still find, and refund, any payment that turns up for it later.
const EXPIRE_WITHOUT_GATEWAY_AFTER_MS = 30 * 60_000;

/** Shared by one pass: a wall-clock budget checked before every batch, and a breaker on consecutive gateway failures. */
function passGuard(budgetMs = SWEEP_BUDGET_MS) {
  const started = Date.now();
  let failures = 0;
  return {
    over: () => Date.now() - started > budgetMs || failures >= GATEWAY_FAILURES_TO_STOP,
    ok: () => void (failures = 0),
    failed: () => void failures++,
  };
}

/**
 * Catches payments whose webhook never arrived, and expires orders nobody paid for. Oldest first and up to 500 a
 * minute, so a lunch rush of abandoned carts can never push a real payment out of the batch; the gateway calls
 * run ten at a time so a full batch still fits well inside the function's time limit.
 */
export async function reconcilePayments(now = Date.now()): Promise<{ paid: number; expired: number }> {
  let paid = 0;
  let expired = 0;
  const guard = passGuard();
  const check = async (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    const order = doc.data() as Order;
    if (!isOnlineOrder(order)) return;
    const ageMin = Math.floor((now - order.createdAt) / 60_000);
    if (ageMin <= CHECK_EVERY_AFTER_MIN && !CHECK_AT_MIN.has(ageMin)) return;
    const closesAt = (order.expiresAt ?? order.createdAt + 15 * 60_000) + 5 * 60_000;
    try {
      let captured: Awaited<ReturnType<typeof getCapturedPayment>>;
      try {
        captured = order.payment.rzpOrderId ? await getCapturedPayment(order.payment.rzpOrderId) : undefined;
        guard.ok();
      } catch (err) {
        guard.failed();
        // Razorpay cannot be asked. A long-overdue order is expired anyway (see EXPIRE_WITHOUT_GATEWAY_AFTER_MS).
        if (now <= closesAt + EXPIRE_WITHOUT_GATEWAY_AFTER_MS) throw err;
        captured = undefined;
      }
      if (captured) {
        const outcome = await settleCapture(doc.id, { amountPaise: captured.amount, rzpPaymentId: captured.id, method: captured.method ?? 'RECONCILED' });
        if (outcome === 'created') paid++;
        return;
      }
      const tooOld = now > closesAt;
      if (!tooOld) return;
      // In a transaction: a webhook can settle this order between the check above and this write, and an
      // order that has just been paid must never be stamped EXPIRED over the top.
      const done = await db.runTransaction(async (tx) => {
        const fresh = (await tx.get(doc.ref)).data() as Order | undefined;
        if (!fresh || !canTransitionOrder(fresh.status, 'EXPIRED')) return false;
        // An online payment opened and never finished is a strike against that diner (see lib/strikes).
        const strikes = fresh.payment.mode === 'ONLINE' && fresh.uid ? strikesRef(fresh.uid) : null;
        const prev = strikes ? ((await tx.get(strikes)).data() as Strikes | undefined) : undefined;
        // The expired order lets go of its coupon at once (a payment that still arrives is refunded as late).
        const hold = fresh.coupon && fresh.uid ? couponHoldRef(fresh.coupon.code, fresh.uid) : null;
        const holdOwner = hold ? ((await tx.get(hold)).data()?.orderId as string | undefined) : undefined;
        const couponDoc = fresh.coupon ? db.collection('coupons').doc(fresh.coupon.code) : null;
        const couponExists = couponDoc ? (await tx.get(couponDoc)).exists : false;
        tx.update(doc.ref, { status: 'EXPIRED', 'payment.status': 'FAILED', expiredAt: now, updatedAt: now });
        if (hold && holdOwner === doc.id) tx.delete(hold);
        if (couponDoc && couponExists) tx.update(couponDoc, { [`pending.${doc.id}`]: FieldValue.delete() });
        if (strikes) tx.set(strikes, nextStrikes(prev, now));
        return true;
      });
      if (done) expired++;
    } catch (err) {
      logger.warn('Reconcile failed for order', { orderId: doc.id, err: (err as Error).message });
    }
  };
  // Every unpaid order, a page at a time, oldest first: however many carts a rush abandons, none is skipped.
  // The time budget keeps one sweep inside the function's limit; whatever is left is first in line next minute.
  let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let q = db.collection('orders').where('status', '==', 'PENDING_PAYMENT').where('createdAt', '<', now - 2 * 60_000).orderBy('createdAt').limit(PAGE);
    if (last) q = q.startAfter(last);
    const page = await q.get();
    for (let i = 0; i < page.docs.length && !guard.over(); i += 10) await Promise.all(page.docs.slice(i, i + 10).map(check));
    if (page.size < PAGE || guard.over()) break;
    last = page.docs[page.docs.length - 1];
  }
  return { paid, expired };
}

// A Razorpay order never closes by itself, so a diner can still complete a payment after we expired the
// order (a UPI request approved late, a checkout window left open). Expired orders are therefore checked
// again at these ages (minutes since expiry); a payment found is refunded in full, never cooked.
const RECHECK_EXPIRED_AT_MIN = new Set([0, 1, 2, 5, 15, 30, 60, 120]);

export async function recheckExpired(now = Date.now()): Promise<number> {
  let refunded = 0;
  const guard = passGuard();
  const check = async (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    const order = doc.data() as Order;
    if (!isOnlineOrder(order) || order.lateRefund || !order.payment.rzpOrderId || !order.expiredAt) return;
    if (!RECHECK_EXPIRED_AT_MIN.has(Math.floor((now - order.expiredAt) / 60_000))) return;
    try {
      let captured: Awaited<ReturnType<typeof getCapturedPayment>>;
      try {
        captured = await getCapturedPayment(order.payment.rzpOrderId);
        guard.ok();
      } catch (err) {
        guard.failed();
        throw err;
      }
      if (!captured) return;
      if ((await settleCapture(doc.id, { amountPaise: captured.amount, rzpPaymentId: captured.id, method: captured.method ?? 'RECONCILED' })) === 'late') refunded++;
    } catch (err) {
      logger.warn('Reconcile failed for order', { orderId: doc.id, err: (err as Error).message });
    }
  };
  // Every expired order of the last two hours, a page at a time: a burst of expiries never hides the newest ones.
  let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let q = db.collection('orders').where('status', '==', 'EXPIRED').where('expiredAt', '>=', now - 121 * 60_000).orderBy('expiredAt').limit(PAGE);
    if (last) q = q.startAfter(last);
    const page = await q.get();
    for (let i = 0; i < page.docs.length && !guard.over(); i += 10) await Promise.all(page.docs.slice(i, i + 10).map(check));
    if (page.size < PAGE || guard.over()) break;
    last = page.docs[page.docs.length - 1];
  }
  return refunded;
}

/** Runs one part of the sweep on its own: if it throws, the failure is logged at ERROR (an alert watches for it) and the other parts still run. */
let failedSteps: string[] = [];
export async function sweepStep<T>(step: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    failedSteps.push(step);
    logger.error('Sweeper step failed', { step, err: (err as Error).message });
    return fallback;
  }
}

/** One full sweep. Each part is independent: a bug or an outage in one never stops payments being recovered or refunds being sent. */
export async function sweep(): Promise<void> {
  failedSteps = [];
  const startedAt = Date.now();
  const timedOut = await sweepStep('timeouts', () => timeOutUnaccepted(), 0);
  await sweepStep('timed-pauses', () => endTimedPauses(), 0);
  const payments = await sweepStep('payments', () => reconcilePayments(), { paid: 0, expired: 0 });
  const lateRefunded = await sweepStep('expired-recheck', () => recheckExpired(), 0);
  const refunds = await sweepStep('refunds', () => sweepRefunds(), { sent: 0, settled: 0 });
  const lateSettled = await sweepStep('late-refunds', () => sweepLateRefunds(), 0);
  if (timedOut || payments.paid || payments.expired || lateRefunded || refunds.sent || refunds.settled || lateSettled) {
    logger.info('Sweep', { timedOut, ...payments, lateRefunded, refundsSent: refunds.sent, refundsSettled: refunds.settled, lateSettled });
  }
  // The manager console shows this: a sweep that has not run (or not succeeded) for a few minutes is red.
  const health: Record<string, unknown> = { lastRunAt: startedAt, tookMs: Date.now() - startedAt, failedSteps };
  if (failedSteps.length === 0) health.lastOkAt = startedAt;
  await db.collection('ops').doc('sweeper').set(health, { merge: true }).catch(() => undefined);
}

// Every minute, around the clock. A payment or a refund can be owed at any hour (a late UPI approval, an order
// placed just before closing), and an idle sweep is four small queries, so there is no hour worth skipping.
/**
 * End of day: a ready ticket nobody marked collected is closed (the food was made and paid for) and flagged
 * autoClosed, so records say nobody confirmed the pickup instead of claiming the diner had it; a ticket still cooking from yesterday is listed for the
 * court manager. Without this, yesterday's open tickets stay open for ever and their orders never finish.
 */
export async function closeYesterday(now = Date.now()): Promise<{ closed: number; flagged: number }> {
  const today = getIstDateKey(new Date(now));
  const open = await db.collection('subOrders').where('status', 'in', ['READY', 'ACCEPTED', 'PREPARING', 'NEW']).where('dateKey', '<', today).limit(500).get();
  let closed = 0;
  let flagged = 0;
  const parents = new Set<string>();
  for (const doc of open.docs) {
    const t = doc.data() as SubOrder;
    // A diner's unaccepted ticket is the minute sweep's job; only the shop's own till tickets can wait here.
    if (t.status === 'NEW' && t.source !== 'counter') continue;
    try {
      if (t.status === 'READY') {
        const done = await db.runTransaction(async (tx) => {
          const fresh = (await tx.get(doc.ref)).data() as SubOrder | undefined;
          if (!fresh || !canTransitionSubOrder(fresh.status, 'COLLECTED')) return false;
          tx.update(doc.ref, { status: 'COLLECTED', 'ts.collected': now, autoClosed: true, updatedAt: now });
          return true;
        });
        if (done) {
          closed++;
          parents.add(t.orderId);
        }
      } else {
        const issue = db.collection('issues').doc(`stuck_${doc.id}`);
        if (!(await issue.get()).exists) {
          await issue.set({ orderId: t.orderId, subOrderId: doc.id, vendorId: t.vendorId, reason: 'ticket_stuck', text:
              t.source === 'counter'
                ? `Till order ${t.token} at ${t.vendorName} from ${t.dateKey} was never finished on the kitchen screen. Ask the shop: if the customer was served, mark it collected; if not, cancel it and check the money was handed back.`
                : `${t.token} at ${t.vendorName} was accepted on ${t.dateKey} but never marked ready. Ask the shop: if the diner was served, mark it collected; if not, cancel it to refund them.`, uid: t.uid ?? null, status: 'open', createdAt: now });
          flagged++;
        }
      }
    } catch (err) {
      logger.error('Sweeper step failed', { step: 'close-yesterday', subOrderId: doc.id, err: (err as Error).message });
    }
  }
  for (const id of parents) await syncParentStatus(id).catch(() => undefined);
  if (closed || flagged) logger.info('Closed yesterday', { closed, flagged });
  return { closed, flagged };
}

export const nightlyClose = onSchedule({ schedule: '15 3 * * *', timeZone: 'Asia/Kolkata', region: REGION, timeoutSeconds: 300, maxInstances: 1, retryCount: 1 }, async () => {
  await closeYesterday();
  await clearSoldOutToday();
});

export const sweeper = onSchedule({ schedule: '* * * * *', timeZone: 'Asia/Kolkata', region: REGION, secrets: RAZORPAY_SECRETS, timeoutSeconds: 120, maxInstances: 1, retryCount: 0 }, sweep);
