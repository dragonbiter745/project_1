import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIstDateKey } from '@foodcourt/shared';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { complaintAction } from '../src/callable/complaints';
import { reportIssue } from '../src/callable/reportIssue';
import { vendorAction } from '../src/callable/vendorAction';
import { buildFinanceReport } from '../src/callable/finance';
import { materializePaidOrder } from '../src/lib/orders';
import { processRefund } from '../src/lib/refunds';
import { ticketMessage } from '../src/triggers/notify';
import { call, fakeRazorpay, resetDb, seed, sessionFor, uniqueUid } from './helpers';

const kitchen = { role: 'vendorStaff', vendorId: 'v-rm', email: 'kitchen@example.test' };
const owner = { role: 'vendorFinance', vendorId: 'v-rm', email: 'owner@example.test' };
const otherShop = { role: 'vendorStaff', vendorId: 'v-sv' };
const line = (itemId: string, vendorId: string) => ({ itemId, vendorId, name: itemId, pricePaise: 1, veg: true, qty: 1 });
const ticketOf = async (id: string) => (await db.doc(`subOrders/${id}`).get()).data()!;

let diner: string;
let orderId: string;
let rm: string;
let sv: string;

/** One paid order at two shops with the ₹1 fee: 120 + 70 + 2 = ₹192. */
beforeEach(async () => {
  await resetDb();
  await seed({ paymentsEnabled: true });
  await db.doc('config/global').update({ platformFeePaise: 100 });
  await db.doc('vendors/v-rm').update({ feePct: 10 });
  diner = uniqueUid();
  const sessionId = await sessionFor(startSession, diner);
  fakeRazorpay({ createOrder: (_u, body) => ({ json: { id: `order_${body.receipt}`, amount: body.amount, currency: 'INR', status: 'created' } }) });
  ({ orderId } = await call(createCheckout, { sessionId, checkoutKey: `sr-${diner}`, items: [line('rm-1', 'v-rm'), line('sv-1', 'v-sv')], customerPhone: '9123456780' }, diner));
  vi.unstubAllGlobals();
  expect(await materializePaidOrder(orderId, { amountPaise: 19200, rzpPaymentId: 'pay_sr1', method: 'upi' })).toBe('created');
  rm = `${orderId}__v-rm`;
  sv = `${orderId}__v-sv`;
});
afterEach(() => vi.unstubAllGlobals());

async function collect(id: string, vendorId: string) {
  for (const action of ['ACCEPT', 'READY', 'COLLECTED']) await call(vendorAction, { subOrderId: id, action }, 'cook', { role: 'vendorStaff', vendorId });
}
const refund = (claims: Record<string, unknown>, id = rm) => call(complaintAction, { action: 'REFUND', subOrderId: id, reply: 'Sorry, refunded.' }, uniqueUid('staff'), claims);
const gateway = (status = 'processed') => fakeRazorpay({ refund: (_u, body) => ({ json: { id: `rfnd_${body.receipt}`, amount: body.amount, receipt: body.receipt, status } }) });

describe('pickup code', () => {
  it('is four digits, the same at every shop of one order, and in the "ready" alert', async () => {
    const [a, b] = [await ticketOf(rm), await ticketOf(sv)];
    expect(a.pickupCode).toMatch(/^[1-9]\d{3}$/);
    expect(b.pickupCode).toBe(a.pickupCode);
    expect(ticketMessage({ status: 'READY', vendorName: 'Roll Me', token: a.token, pickupCode: a.pickupCode })!.body).toContain(a.pickupCode);
    // Paying twice (webhook and reconciler) never changes it.
    expect(await materializePaidOrder(orderId, { amountPaise: 19200, rzpPaymentId: 'pay_sr1' })).toBe('already');
    expect((await ticketOf(rm)).pickupCode).toBe(a.pickupCode);
  });
});

describe('bad-food refunds', () => {
  it('only the shop that made the food, or the manager, may refund, and only once it was collected', async () => {
    await expect(refund(kitchen)).rejects.toMatchObject({ code: 'failed-precondition' });
    await collect(rm, 'v-rm');
    await expect(refund(otherShop)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(refund({})).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await ticketOf(rm)).refund).toBeUndefined();
    expect(await refund(owner)).toEqual({ status: 'refunding' });
  });

  it('pays the diner their share once, takes it off that shop only, and leaves the court whole', async () => {
    await collect(rm, 'v-rm');
    await collect(sv, 'v-sv');
    const today = getIstDateKey();
    const before = await buildFinanceReport(today, today);
    const calls = gateway();
    // Two staff press refund together, and the trigger and sweeper both run.
    const results = await Promise.all([refund(kitchen), refund(owner)]);
    expect(results.map((r: { status: string }) => r.status).sort()).toEqual(['already-refunded', 'refunding']);
    await Promise.all([processRefund(rm), processRefund(rm)]);
    expect(new Set(calls.map((c) => c.body.receipt)).size).toBe(1);
    // 192 × 120/190, rounded down.
    const amount = Math.floor((19200 * 12000) / 19000);
    expect(await ticketOf(rm)).toMatchObject({ status: 'COLLECTED', shopRefundPaise: amount, refund: { status: 'PROCESSED', amountPaise: amount, paidBy: 'shop' } });

    const after = await buildFinanceReport(today, today);
    const shop = (r: typeof after, id: string) => r.shops.find((s) => s.vendorId === id)!;
    expect(shop(after, 'v-rm')).toMatchObject({ salesPaise: 12000, commissionPaise: 1200, shopRefundsPaise: amount, payablePaise: 12000 - 1200 - amount, balanceDuePaise: 12000 - 1200 - amount });
    expect(shop(after, 'v-sv').payablePaise).toBe(shop(before, 'v-sv').payablePaise);
    // What the court keeps (money in, minus refunds, minus what it owes shops) is exactly what it was.
    expect(after.netPaise - after.payablePaise).toBe(before.netPaise - before.payablePaise);
    // The audit trail names who did it.
    const audit = await db.collection('auditLogs').where('area', '==', 'complaints').get();
    expect(audit.docs.map((d) => d.data().action)).toEqual(['REFUND']);
  });

  it('leaves the rest for another shop that cancels later, never more than was paid', async () => {
    await collect(rm, 'v-rm');
    const calls = gateway();
    await refund(kitchen);
    await processRefund(rm);
    await call(vendorAction, { subOrderId: sv, action: 'REJECT', reason: 'Out of batter' }, 'cook', otherShop);
    await processRefund(sv);
    expect(calls.map((c) => c.body.amount as number).reduce((n, a) => n + a, 0)).toBe(19200);
  });

  it('keeps the coupon cost of food the shop refunded when the other shop cancels', async () => {
    await db.doc(`orders/${orderId}`).update({ coupon: { code: 'TEN', title: 'Ten', discountPaise: 1900 }, couponCostPaise: 1900, 'totals.totalPaise': 17300 });
    await collect(rm, 'v-rm');
    gateway();
    await refund(kitchen);
    await processRefund(rm);
    expect((await db.doc(`orders/${orderId}`).get()).data()!.couponCostPaise).toBe(1900);
    await call(vendorAction, { subOrderId: sv, action: 'REJECT', reason: 'Out of batter' }, 'cook', otherShop);
    await processRefund(sv);
    expect((await db.doc(`orders/${orderId}`).get()).data()!.couponCostPaise).toBe(1200);
  });

  it('refuses money that never came through Qrave, and orders older than a week', async () => {
    await collect(rm, 'v-rm');
    await db.doc(`subOrders/${rm}`).update({ paymentMode: 'COUNTER' });
    await expect(refund(kitchen)).rejects.toMatchObject({ code: 'failed-precondition' });
    await db.doc(`subOrders/${rm}`).update({ paymentMode: 'ONLINE', 'ts.collected': Date.now() - 8 * 86_400_000 });
    await expect(refund(kitchen)).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(await refund({ role: 'master' })).toEqual({ status: 'refunding' });
  });
});

describe('complaints at the shop', () => {
  it('shows the shop who, which code and what they ate; only that shop can answer; a refund answers it', async () => {
    const code = (await ticketOf(rm)).pickupCode;
    const { issueId } = await call(reportIssue, { orderId, subOrderId: rm, reason: 'quality', text: 'Cold' }, diner);
    const issue = (await db.doc(`issues/${issueId}`).get()).data()!;
    expect(issue).toMatchObject({ vendorId: 'v-rm', pickupCode: code, dishes: '1 × Paneer Roll' });
    expect(issue.customerName).toBeTruthy();
    const reply = { action: 'REPLY', issueId, reply: 'Come back for a fresh one.' };
    await expect(call(complaintAction, reply, uniqueUid('staff'), otherShop)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(complaintAction, reply, diner)).rejects.toMatchObject({ code: 'permission-denied' });
    await call(complaintAction, reply, uniqueUid('staff'), kitchen);
    expect((await db.doc(`issues/${issueId}`).get()).data()).toMatchObject({ status: 'resolved', resolution: reply.reply });

    await call(reportIssue, { orderId, subOrderId: rm, reason: 'quality', text: 'Still cold' }, diner);
    await collect(rm, 'v-rm');
    await refund(kitchen);
    expect((await db.doc(`orders/${orderId}`).get()).data()!.complaints[rm]).toMatchObject({ status: 'answered', reply: 'Sorry, refunded.' });
    expect((await db.doc(`issues/${issueId}`).get()).data()!.status).toBe('resolved');
  });
});
