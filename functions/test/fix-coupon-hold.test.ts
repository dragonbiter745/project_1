import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { couponAdmin } from '../src/callable/coupons';
import { razorpayWebhook } from '../src/webhook/razorpayWebhook';
import { reconcilePayments } from '../src/scheduled/sweeper';
import { call, fakeRazorpay, resetDb, seed, sessionFor, sign, uniqueUid, webhookCall } from './helpers';

// Security fix: a coupon hold lasts as long as its order can still be paid, a coupon order paid after that is
// refunded, and paying one order never frees another order's hold (audit run-2: coupons/hold-lapses-before-order-payable).
const master = { role: 'master', email: 'boss@example.test' };
const cart = [
  { itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 1, veg: true, qty: 2 },
  { itemId: 'sv-1', vendorId: 'v-sv', name: 'Masala Dosa', pricePaise: 1, veg: true, qty: 1 },
];
const FULL = 31000;
const google = { firebase: { sign_in_provider: 'google.com' }, email: 'once@example.test' };
const MIN = 60_000;

const couponBase = { title: 'Audit', minOrderPaise: 0, scope: { kind: 'ALL' }, audience: 'EVERYONE', showInWallet: true, startsAt: 0, endsAt: null };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('coupon holds cover the whole payable life of an order', () => {
  let uid = '';
  let sessionId = '';

  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    uid = uniqueUid('fixdiner');
    sessionId = await sessionFor(startSession, uid);
    fakeRazorpay({
      createOrder: (_u, body) => ({ json: { id: `order_${body.receipt}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' } }),
      orderPayments: () => ({ json: { items: [] } }), // nothing captured yet when the sweeper asks
    });
  });

  const checkout = (key: string, items = cart) => call<any>(createCheckout, { sessionId, checkoutKey: key, items, customerPhone: '9123456780', couponCode: 'PV06ONCE' }, uid, google);
  const pay = (orderId: string, amount: number, payId: string) => {
    const body = { event: 'payment.captured', payload: { payment: { entity: { id: payId, order_id: `order_${orderId}`, amount, currency: 'INR', status: 'captured', method: 'upi' } } } };
    return webhookCall(razorpayWebhook as any, body, { 'x-razorpay-signature': sign(JSON.stringify(body)) });
  };

  it('a second order takes the coupon only by closing the first; only one of them can ever use it', async () => {
    await call(couponAdmin, { action: 'SAVE', create: true, coupon: { ...couponBase, code: 'PV06ONCE', kind: 'FLAT', flatPaise: 5000, firstOrderOnly: true, perCustomerLimit: 1, totalLimit: 1 } }, 'boss', master);
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const a = await checkout('fix-key-A');
    vi.setSystemTime(t0 + 21 * MIN);
    await reconcilePayments(t0 + 21 * MIN);
    const b = await checkout('fix-key-B');
    expect((await db.doc(`orders/${a.orderId}`).get()).data()!.status).toBe('EXPIRED');
    expect((await db.doc(`couponHolds/PV06ONCE_${uid}`).get()).data()?.orderId).toBe(b.orderId);
    vi.setSystemTime(t0 + 23 * MIN);
    // Both get paid: the closed one goes back in full, the open one is cooked, and the coupon counts once.
    const ra = await pay(a.orderId, a.totalPaise, 'pay_fix_A');
    expect((ra.payload as any).outcome).toBe('late');
    expect((await db.doc(`orders/${a.orderId}`).get()).data()!.lateRefund).toMatchObject({ amountPaise: a.totalPaise, paymentId: 'pay_fix_A' });
    const rb = await pay(b.orderId, b.totalPaise, 'pay_fix_B');
    expect((rb.payload as any).outcome).toBe('created');
    const coupon = (await db.doc('coupons/PV06ONCE').get()).data()!;
    expect(coupon.usedCount).toBe(1);
  });

  it('a coupon order paid after its hold ran out is refunded, and does not free the newer order\'s hold', async () => {
    await call(couponAdmin, { action: 'SAVE', create: true, coupon: { ...couponBase, code: 'PV06ONCE', kind: 'FLAT', flatPaise: 1000, firstOrderOnly: false, perCustomerLimit: 2, totalLimit: 100 } }, 'boss', master);
    const a = await checkout('fix-var-A', [cart[0]!]);
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0 + 31 * MIN);
    const b = await checkout('fix-var-B', [cart[1]!]);
    expect((await db.doc(`couponHolds/PV06ONCE_${uid}`).get()).data()?.orderId).toBe(b.orderId);
    const ra = await pay(a.orderId, a.totalPaise, 'pay_fix_A');
    expect((ra.payload as any).outcome).toBe('late');
    expect((await db.doc(`couponHolds/PV06ONCE_${uid}`).get()).data()?.orderId).toBe(b.orderId);
    // A third cart closes the second and takes over its hold: there is still only one payable coupon order.
    const c = await checkout('fix-var-C', cart);
    expect((await db.doc(`orders/${b.orderId}`).get()).data()!.status).toBe('EXPIRED');
    expect((await db.doc(`couponHolds/PV06ONCE_${uid}`).get()).data()?.orderId).toBe(c.orderId);
    const use = await db.doc(`couponUses/PV06ONCE_${uid}`).get();
    expect(use.exists ? use.data()!.count : 0).toBe(0);
  });
});

describe('an expired coupon order lets go of its coupon', () => {
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    fakeRazorpay({
      createOrder: (_u, body) => ({ json: { id: `order_${body.receipt}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' } }),
      orderPayments: () => ({ json: { items: [] } }),
    });
  });

  it('frees the hold and the reservation when the sweeper expires the order', async () => {
    const uid = uniqueUid('exp');
    const sessionId = await sessionFor(startSession, uid);
    await call(couponAdmin, { action: 'SAVE', create: true, coupon: { ...couponBase, code: 'EXPONE', kind: 'FLAT', flatPaise: 1000, firstOrderOnly: false, perCustomerLimit: 1, totalLimit: 5 } }, 'boss', master);
    const a = await call<any>(createCheckout, { sessionId, checkoutKey: 'exp-key-0001', items: [cart[0]!], customerPhone: '9123456780', couponCode: 'EXPONE' }, uid, google);
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0 + 26 * MIN);
    await reconcilePayments(t0 + 26 * MIN);
    expect((await db.doc(`orders/${a.orderId}`).get()).data()!.status).toBe('EXPIRED');
    expect((await db.doc(`couponHolds/EXPONE_${uid}`).get()).exists).toBe(false);
    expect((await db.doc('coupons/EXPONE').get()).data()!.pending?.[a.orderId]).toBeUndefined();
  });
});
