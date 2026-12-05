// Security fix: a table session orders only while its table is on and still carries the QR it was opened
// with (audit run-2: checkout/session-not-rebound-to-current-table-qr).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { call, fakeRazorpay, resetDb, seed, sessionFor, uniqueUid } from './helpers';

const items = [{ itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 12000, veg: true, qty: 1 }];
const NEW_QR = 'Zr8kP2qM9vR4tLw8nB3ydB';

afterEach(() => vi.unstubAllGlobals());

describe('checkout re-checks the table behind a session', () => {
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    fakeRazorpay({ createOrder: (_u, body) => ({ json: { id: `order_${body.receipt}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' } }) });
  });

  it('refuses a session whose table QR was replaced, and works again after scanning the new QR', async () => {
    const uid = uniqueUid('qr');
    const sessionId = await sessionFor(startSession, uid);
    await db.doc('tables/tbl-14').update({ qrToken: NEW_QR });
    await expect(call(createCheckout, { sessionId, checkoutKey: 'qr-key-0001', items, customerPhone: '9123456780' }, uid)).rejects.toMatchObject({ code: 'failed-precondition' });
    const again = await call<{ sessionId: string }>(startSession, { qrToken: NEW_QR }, uid);
    const res = await call<any>(createCheckout, { sessionId: again.sessionId, checkoutKey: 'qr-key-0002', items, customerPhone: '9123456780' }, uid);
    expect(res.status).toBe('PENDING_PAYMENT');
  });

  it('refuses a session whose table was switched off', async () => {
    const uid = uniqueUid('qr');
    const sessionId = await sessionFor(startSession, uid);
    await db.doc('tables/tbl-14').update({ active: false });
    await expect(call(createCheckout, { sessionId, checkoutKey: 'qr-key-0003', items, customerPhone: '9123456780' }, uid)).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});
