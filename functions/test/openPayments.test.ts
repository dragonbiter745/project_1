import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCheckout } from '../src/callable/createCheckout';
import { startSession } from '../src/callable/startSession';
import { db } from '../src/db';
import { settleCapture } from '../src/lib/payments';
import { call, fakeRazorpay, resetDb, seed, sessionFor, uniqueUid } from './helpers';

const line = (itemId: string, name: string, pricePaise: number) => ({ itemId, vendorId: 'v-rm', name, pricePaise, veg: true, qty: 1 });
const roll = [line('rm-1', 'Paneer Roll', 12000)];
const egg = [line('rm-2', 'Egg Roll', 9000)];

describe('one open payment per diner', () => {
  let uid: string;
  let sessionId: string;
  let paid: Record<string, { id: string; amount: number }>;
  let refunds: any[];

  beforeEach(async () => {
    vi.unstubAllGlobals();
    await resetDb();
    await seed({ paymentsEnabled: true });
    uid = uniqueUid();
    sessionId = await sessionFor(startSession, uid);
    paid = {};
    refunds = [];
    let n = 0;
    fakeRazorpay({
      createOrder: (_u, body) => ({ json: { id: `order_${++n}`, amount: body.amount, receipt: body.receipt } }),
      orderPayments: (url) => {
        const p = paid[url.match(/orders\/([^/]+)\/payments/)![1]!];
        return { json: { items: p ? [{ ...p, status: 'captured', method: 'upi' }] : [] } };
      },
      refund: (_u, body) => {
        refunds.push(body);
        return { json: { id: 'rfnd_1', amount: body.amount, receipt: body.receipt, status: 'processed' } };
      },
    });
  });
  const order = async (id: string) => (await db.doc(`orders/${id}`).get()).data()!;

  it('closes the old cart, and refunds it in full if it is paid late', async () => {
    const a = await call(createCheckout, { sessionId, checkoutKey: 'cart-one-0001', items: roll }, uid);
    const b = await call(createCheckout, { sessionId, checkoutKey: 'cart-two-0001', items: egg }, uid);
    expect((await order(a.orderId)).status).toBe('EXPIRED');
    expect((await order(b.orderId)).status).toBe('PENDING_PAYMENT');
    expect((await db.doc(`checkoutStrikes/${uid}`).get()).exists).toBe(false);

    expect(await settleCapture(b.orderId, { amountPaise: 9000, rzpPaymentId: 'pay_b' })).toBe('created');
    expect(await settleCapture(a.orderId, { amountPaise: 12000, rzpPaymentId: 'pay_a' })).toBe('late');
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amount).toBe(12000);
    expect((await db.collection('subOrders').where('uid', '==', uid).get()).size).toBe(1);
  });

  it('shows the old order instead of charging again when its money had already arrived', async () => {
    const a = await call(createCheckout, { sessionId, checkoutKey: 'cart-one-0002', items: roll }, uid);
    paid[a.razorpayOrderId] = { id: 'pay_a', amount: 12000 };
    const b = await call(createCheckout, { sessionId, checkoutKey: 'cart-two-0002', items: egg }, uid);
    expect(b).toMatchObject({ orderId: a.orderId, status: 'PAID', alreadyPaid: true });
    expect((await db.collection('orders').where('uid', '==', uid).get()).size).toBe(1);
    const c = await call(createCheckout, { sessionId, checkoutKey: 'cart-two-0003', items: egg, allowRepeat: true }, uid);
    expect(c.status).toBe('PENDING_PAYMENT');
  });

  it("never touches another diner's open payment", async () => {
    const other = uniqueUid();
    const a = await call(createCheckout, { sessionId: await sessionFor(startSession, other), checkoutKey: 'other-0001', items: roll }, other);
    await call(createCheckout, { sessionId, checkoutKey: 'mine-0001', items: egg }, uid);
    expect((await order(a.orderId)).status).toBe('PENDING_PAYMENT');
  });
});
