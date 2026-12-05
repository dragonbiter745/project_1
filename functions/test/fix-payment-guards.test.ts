// Security fix: only an online order this server opened can be settled, refunded or matched by a gateway id
// (audit run-2: orders-counter-create-unbounded-fields-drive-server-refunds and its variant sinks), and the
// sweeper stops asking a failing gateway and still reaches every order (sweeper/oldest-first-backlog).
// Documents below are injected with the admin SDK to stand for any badly written order.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db';
import { sweepLateRefunds } from '../src/lib/payments';
import { recheckExpired, reconcilePayments } from '../src/scheduled/sweeper';
import { razorpayWebhook } from '../src/webhook/razorpayWebhook';
import { fakeRazorpay, resetDb, sign, uniqueUid, webhookCall } from './helpers';

const MIN = 60_000;
const signed = (body: unknown) => webhookCall(razorpayWebhook, body, { 'x-razorpay-signature': sign(JSON.stringify(body)), 'x-razorpay-event-id': uniqueUid('evt') });
const forged = { source: 'counter', createdBy: 'staff-v-rm', vendorId: 'v-rm', uid: 'staff-v-rm', items: [{ itemId: 'rm-1', vendorId: 'v-rm', name: 'x', pricePaise: 15000, qty: 1, veg: true, categoryId: 'c' }], dateKey: '2026-12-06', totals: { subtotalPaise: 15000, totalPaise: 15000 } };

afterEach(() => vi.unstubAllGlobals());

describe('money paths ignore anything that is not a server online order', () => {
  beforeEach(resetDb);

  it('sweepLateRefunds sends nothing for a counter document carrying a pending lateRefund', async () => {
    const calls = fakeRazorpay({ refund: (_u, b) => ({ json: { id: 'rfnd_x', amount: b.amount, status: 'processed' } }) });
    await db.doc('orders/0forged').set({ ...forged, status: 'EXPIRED', createdAt: Date.now(), payment: { mode: 'COUNTER', rzpOrderId: 'order_V' }, lateRefund: { status: 'PENDING', reason: 'late', amountPaise: 15000, paymentId: 'pay_VICTIM', refundId: 'rl_0forged', createdAt: 1 } });
    await sweepLateRefunds();
    expect(calls.filter((c) => c.url.includes('/refund'))).toHaveLength(0);
  });

  it('recheckExpired does not refund a capture through a counter document', async () => {
    const calls = fakeRazorpay({
      orderPayments: () => ({ json: { items: [{ id: 'pay_VICTIM2', amount: 15000, status: 'captured', order_id: 'order_VICTIM2', method: 'upi' }] } }),
      refund: (_u, b) => ({ json: { id: 'rfnd_y', amount: b.amount, status: 'processed' } }),
    });
    const now = Date.now();
    await db.doc('orders/0forged2').set({ ...forged, status: 'EXPIRED', expiredAt: now, createdAt: now - 20 * MIN, payment: { mode: 'COUNTER', rzpOrderId: 'order_VICTIM2' } });
    await recheckExpired(now);
    expect(calls.filter((c) => c.url.includes('/refund'))).toHaveLength(0);
  });

  it('a refund webhook and a chargeback reach the real order, not a document that sorts before it', async () => {
    fakeRazorpay({});
    const real = 'oaaaaaaaaaaaaaaaaaaaaaaaa';
    await db.doc(`orders/${real}`).set({ uid: 'u1', source: 'app', status: 'EXPIRED', items: [], totals: { totalPaise: 12000 }, createdAt: 1, payment: { mode: 'ONLINE', rzpOrderId: 'order_R', rzpPaymentId: 'pay_VICTIM' }, lateRefund: { status: 'PENDING', reason: 'late', amountPaise: 12000, paymentId: 'pay_VICTIM', refundId: `rl_${real}`, gatewayRefundId: 'rfnd_real', createdAt: 1 } });
    await db.doc('orders/0forged').set({ ...forged, status: 'EXPIRED', createdAt: 1, payment: { mode: 'COUNTER', rzpPaymentId: 'pay_VICTIM' }, lateRefund: { status: 'PENDING', reason: 'late', amountPaise: 99999, paymentId: 'pay_VICTIM', refundId: `rl_${real}`, gatewayRefundId: 'rfnd_forged', createdAt: 1 } });
    await signed({ event: 'refund.failed', payload: { refund: { entity: { id: 'rfnd_real', receipt: `rl_${real}`, status: 'failed' } } } });
    expect((await db.doc(`orders/${real}`).get()).data()!.lateRefund.status).toBe('FAILED');
    expect((await db.doc('orders/0forged').get()).data()!.lateRefund.status).toBe('PENDING');
    expect((await db.doc('issues/late_0forged').get()).exists).toBe(false);

    await signed({ event: 'payment.dispute.created', payload: { dispute: { entity: { id: 'disp_1', payment_id: 'pay_VICTIM', amount: 12000, status: 'open' } } } });
    expect((await db.doc('disputes/disp_1').get()).data()!.orderId).toBe(real);
  });

  it('a captured payment for a counter document creates no tickets', async () => {
    fakeRazorpay({});
    await db.doc('orders/0forged3').set({ ...forged, status: 'PENDING_PAYMENT', createdAt: Date.now(), payment: { mode: 'COUNTER', rzpOrderId: 'order_F3' } });
    const res = await signed({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_F3', order_id: 'order_F3', amount: 15000, currency: 'INR', method: 'upi' } } } });
    expect(res.status).toBe(200);
    expect((await db.collection('subOrders').where('orderId', '==', '0forged3').get()).size).toBe(0);
    expect((await db.doc('orders/0forged3').get()).data()!.status).toBe('PENDING_PAYMENT');
  });
});

describe('sweeper under a failing gateway', () => {
  beforeEach(resetDb);

  async function seedPending(n: number, createdAt: number, uid: string, prefix: string) {
    const b = db.batch();
    for (let j = 0; j < n; j++) {
      b.set(db.doc(`orders/${prefix}${j}`), { uid, sessionId: 's', source: 'app', status: 'PENDING_PAYMENT', createdAt: createdAt + j, expiresAt: createdAt + j + 15 * MIN, payment: { mode: 'ONLINE', status: 'PENDING', rzpOrderId: `order_${prefix}${j}` }, items: [] });
    }
    await b.commit();
  }

  it('stops asking after repeated failures, and still expires long-overdue orders', async () => {
    const calls = fakeRazorpay({ orderPayments: () => ({ status: 429, json: { error: { description: 'Too many requests' } } }) });
    const now = Date.now();
    await seedPending(50, now - 90 * MIN, 'u-old', 'old');
    const r = await reconcilePayments(now);
    expect(calls.length).toBeLessThan(50);
    expect(r.expired).toBeGreaterThan(0);
  }, 120_000);

  it('does not expire a recent order just because the gateway failed', async () => {
    fakeRazorpay({ orderPayments: () => ({ status: 503, json: { error: { description: 'down' } } }) });
    const now = Date.now();
    await seedPending(3, now - 25 * MIN, 'u-new', 'rec');
    const r = await reconcilePayments(now);
    expect(r.expired).toBe(0);
    expect((await db.collection('orders').where('status', '==', 'PENDING_PAYMENT').get()).size).toBe(3);
  }, 120_000);

  it('recheckExpired reaches the newest expired orders past the first page', async () => {
    const calls = fakeRazorpay({ orderPayments: () => ({ json: { items: [] } }) });
    const now = Date.now();
    for (let i = 0; i < 600; i += 300) {
      const b = db.batch();
      for (let j = i; j < i + 300; j++) {
        const id = j < 500 ? `old${j}` : `new${j}`;
        const expiredAt = j < 500 ? now - 5 * MIN - 30_000 + j : now - 30_000 + j;
        b.set(db.doc(`orders/${id}`), { uid: 'u4', source: 'app', status: 'EXPIRED', createdAt: expiredAt - 25 * MIN, expiredAt, payment: { mode: 'ONLINE', status: 'FAILED', rzpOrderId: `order_${id}` }, items: [] });
      }
      await b.commit();
    }
    await recheckExpired(now);
    expect(calls.filter((c) => c.url.includes('order_new')).length).toBe(100);
  }, 120_000);
});
