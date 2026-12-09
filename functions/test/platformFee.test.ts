import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeOrderTotals, type GlobalConfig } from '@foodcourt/shared';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { call, fakeRazorpay, resetDb, seed, sessionFor, uniqueUid } from './helpers';

// Qrave's fee is ₹1 per dish on app orders (not per order, and not on orders paid at the counter).
const config = (fee: number): GlobalConfig =>
  ({ pointsPerRupee: 0.1, pointsExpiryDays: 90, gstPct: 5, taxInclusive: true, platformFeePaise: fee, flags: { paymentsEnabled: true, loyaltyEnabled: false, maintenance: false } }) as GlobalConfig;
const lines = [
  { pricePaise: 12000, qty: 2 },
  { pricePaise: 7000, qty: 1 },
];

describe('platform fee per dish', () => {
  it('charges the fee once for every dish on an app order', () => {
    const t = computeOrderTotals({ items: lines, config: config(100) });
    expect(t).toMatchObject({ subtotalPaise: 31000, platformFeePaise: 300, totalPaise: 31300 });
    expect(computeOrderTotals({ items: [{ pricePaise: 5000, qty: 4 }], config: config(100) }).platformFeePaise).toBe(400);
  });

  it('charges nothing when the fee is off, and nothing on a counter order', () => {
    expect(computeOrderTotals({ items: lines, config: config(0) })).toMatchObject({ platformFeePaise: 0, totalPaise: 31000 });
    expect(computeOrderTotals({ items: lines, config: config(100), channel: 'counter' })).toMatchObject({ platformFeePaise: 0, totalPaise: 31000 });
  });

  it('keeps GST on the dish prices only (the fee is Qrave\'s own line)', () => {
    const withFee = computeOrderTotals({ items: lines, config: config(100) });
    const without = computeOrderTotals({ items: lines, config: config(0) });
    expect(withFee.taxPaise).toBe(without.taxPaise);
  });
});

describe('checkout with the per-dish fee', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    await db.doc('config/global').update({ platformFeePaise: 100 });
  });
  const cart = [
    { itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 1, veg: true, qty: 2 },
    { itemId: 'sv-1', vendorId: 'v-sv', name: 'Masala Dosa', pricePaise: 1, veg: true, qty: 1 },
  ];

  it('asks Razorpay for dish prices plus ₹1 a dish, ignoring any price the phone sends, and records the split', async () => {
    const amounts: number[] = [];
    fakeRazorpay({ createOrder: (_u, body) => { amounts.push(body.amount); return { json: { id: `order_${body.receipt}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' } }; } });
    const uid = uniqueUid('fee');
    const sessionId = await sessionFor(startSession, uid);
    const res = await call<any>(createCheckout, { sessionId, checkoutKey: 'fee-key-0001', items: cart, customerPhone: '9123456780' }, uid);
    expect(amounts).toEqual([31300]);
    const order = (await db.doc(`orders/${res.orderId}`).get()).data()!;
    expect(order.totals).toMatchObject({ subtotalPaise: 31000, platformFeePaise: 300, totalPaise: 31300 });
  });

  it('puts no fee on an order the shop rings up at its own counter', async () => {
    const res = await call<any>(createCheckout, { checkoutKey: 'fee-counter-01', items: [cart[0]!], source: 'counter', paymentMethod: 'cash' }, uniqueUid('staff'), { role: 'vendorStaff', vendorId: 'v-rm' });
    const order = (await db.doc(`orders/${res.orderId}`).get()).data()!;
    expect(order.totals).toMatchObject({ subtotalPaise: 24000, platformFeePaise: 0, totalPaise: 24000 });
  });
});
