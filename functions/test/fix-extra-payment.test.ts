// Security fix: a second captured payment on an order already settled with another payment is raised to the
// manager and the nightly check, never kept silently (audit run-2: payments/settlement-keyed-by-order-not-payment).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIstDateKey } from '@foodcourt/shared';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { razorpayWebhook } from '../src/webhook/razorpayWebhook';
import { reconcileDay } from '../src/scheduled/dailyReconcile';
import { call, fakeRazorpay, resetDb, seed, sessionFor, sign, uniqueUid, webhookCall } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const cart = [{ itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 1, veg: true, qty: 1 }];
const TOTAL = 12000;
const dateKey = getIstDateKey();
const nowSec = () => Math.floor(Date.now() / 1000);
let n = 0;
let gatewayList: unknown[] = [];
const gateway = () =>
  fakeRazorpay({
    createOrder: (_u, body) => ({ json: { id: `order_pv09_${++n}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' } }),
    refund: (url, body) => ({ json: { id: `rfnd_${url.split('/payments/')[1]!.split('/')[0]}`, amount: body.amount, receipt: body.receipt, status: 'processed' } }),
    getOrder: () => ({ json: { items: gatewayList } }), // GET /payments?from=... (listReceivedPayments)
  });
const signed = (body: unknown) => webhookCall(razorpayWebhook, body, { 'x-razorpay-signature': sign(JSON.stringify(body)), 'x-razorpay-event-id': uniqueUid('evt') });
const captured = (rzpOrderId: string, id: string, amount = TOTAL) => ({ event: 'payment.captured', payload: { payment: { entity: { id, order_id: rzpOrderId, amount, currency: 'INR', method: 'upi' } } } });
const refundCalls = (calls: ReturnType<typeof fakeRazorpay>, payId: string) => calls.filter((c) => c.method === 'POST' && c.url.endsWith(`/payments/${payId}/refund`));

describe('a second captured payment on one Razorpay order', () => {
  let uid = '';
  let sessionId = '';
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    uid = uniqueUid();
    sessionId = await sessionFor(startSession, uid);
  });

  it('on a paid order: the order stays paid with pay_A, and pay_B opens a refund issue', async () => {
    gateway();
    const o = await call(createCheckout, { sessionId, checkoutKey: 'fix-extra-a-key1', items: cart }, uid);
    await signed(captured(o.razorpayOrderId, 'pay_A'));
    const rB = await signed(captured(o.razorpayOrderId, 'pay_B'));
    expect(rB.payload).toMatchObject({ outcome: 'already' });
    expect((await db.doc(`orders/${o.orderId}`).get()).data()!.payment.rzpPaymentId).toBe('pay_A');
    const issue = (await db.doc('issues/extra_pay_B').get()).data();
    expect(issue).toMatchObject({ reason: 'extra_payment', orderId: o.orderId, status: 'open' });
    // A replay does not open a second issue.
    await signed(captured(o.razorpayOrderId, 'pay_B'));
    expect((await db.collection('issues').where('reason', '==', 'extra_payment').get()).size).toBe(1);
  });

  it('on a refunded late order: pay_B is flagged, and the nightly check reports it', async () => {
    gateway();
    const o = await call(createCheckout, { sessionId, checkoutKey: 'fix-extra-b-key1', items: cart }, uid);
    await db.doc(`orders/${o.orderId}`).update({ status: 'EXPIRED', 'payment.status': 'FAILED', expiredAt: Date.now() });
    await signed(captured(o.razorpayOrderId, 'pay_A'));
    await signed(captured(o.razorpayOrderId, 'pay_B'));
    expect((await db.doc('issues/extra_pay_B').get()).exists).toBe(true);
    gatewayList = [
      { id: 'pay_A', order_id: o.razorpayOrderId, amount: TOTAL, currency: 'INR', status: 'refunded', method: 'upi', created_at: nowSec() },
      { id: 'pay_B', order_id: o.razorpayOrderId, amount: TOTAL, currency: 'INR', status: 'captured', method: 'upi', created_at: nowSec() },
    ];
    const report = await reconcileDay(dateKey);
    expect(report.ok).toBe(false);
    expect(report.discrepancies).toBeGreaterThanOrEqual(1);
  });
});
