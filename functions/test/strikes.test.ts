import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import { startSession } from '../src/callable/startSession';
import { createCheckout } from '../src/callable/createCheckout';
import { reconcilePayments } from '../src/scheduled/sweeper';
import { cooldownMs, nextStrikes } from '../src/lib/strikes';
import { call, resetDb, seed, sessionFor, uniqueUid } from './helpers';

const cart = [{ itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 1, veg: true, qty: 1 }];
const MIN = 60_000;

describe('abandoned-payment cooldown', () => {
  it('lets four go free, then doubles from 2 minutes up to 15', () => {
    expect([1, 3, 4, 5, 6, 7, 8, 12].map((n) => cooldownMs(n) / MIN)).toEqual([0, 0, 0, 2, 4, 8, 15, 15]);
  });

  it('starts again from one strike once the last is more than 6 hours old', () => {
    const now = Date.now();
    const old = nextStrikes(nextStrikes(nextStrikes(undefined, now - 8 * 60 * MIN), now - 8 * 60 * MIN), now - 7 * 60 * MIN);
    expect(old.strikes).toBe(3);
    expect(nextStrikes(old, now)).toMatchObject({ strikes: 1, until: 0 });
  });

  describe('end to end', () => {
    let uid = '';
    let sessionId = '';
    beforeEach(async () => {
      await resetDb();
      await seed({ paymentsEnabled: true });
      uid = uniqueUid();
      sessionId = await sessionFor(startSession, uid);
    });

    const abandoned = (id: string, owner: string, createdAt: number) =>
      db.doc(`orders/${id}`).set({ uid: owner, sessionId, status: 'PENDING_PAYMENT', createdAt, expiresAt: createdAt + 20 * MIN, payment: { mode: 'ONLINE', status: 'PENDING', rzpOrderId: null }, items: [], vendorIds: ['v-rm'] });

    it('counts each expired unpaid online order and makes the fifth one wait', async () => {
      const now = Date.now();
      for (const id of ['ab1', 'ab2', 'ab3', 'ab4', 'ab5']) await abandoned(id, uid, now - 40 * MIN);
      expect((await reconcilePayments(now)).expired).toBe(5);
      const s = (await db.doc(`checkoutStrikes/${uid}`).get()).data()!;
      expect(s.strikes).toBe(5);
      expect(s.until).toBe(now + 2 * MIN);
      await expect(call(createCheckout, { sessionId, checkoutKey: 'after-strikes-01', items: cart }, uid)).rejects.toMatchObject({ code: 'resource-exhausted', message: expect.stringMatching(/wait 2 minutes/) });
      // The cart lock is freed, so the same cart can be paid once the wait is over.
      expect((await db.collection('checkoutLocks').where('uid', '==', uid).get()).size).toBe(0);
    });

    it('never touches another diner, and two abandoned payments cost nothing', async () => {
      const other = uniqueUid();
      const now = Date.now();
      for (const id of ['x1', 'x2', 'x3']) await abandoned(id, other, now - 40 * MIN);
      for (const id of ['y1', 'y2']) await abandoned(id, uid, now - 40 * MIN);
      await reconcilePayments(now);
      expect((await db.doc(`checkoutStrikes/${uid}`).get()).data()).toMatchObject({ strikes: 2, until: 0 });
      expect((await db.doc(`checkoutStrikes/${other}`).get()).data()?.strikes).toBe(3);
    });
  });
});
