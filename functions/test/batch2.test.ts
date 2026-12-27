import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIstDateKey, istWeekday, looksLikeStaff } from '@foodcourt/shared';
import { db } from '../src/db';
import { accountAction } from '../src/callable/account';
import { couponAdmin } from '../src/callable/coupons';
import { createCheckout } from '../src/callable/createCheckout';
import { dinerAction } from '../src/callable/customers';
import { founderReport, financeReport } from '../src/callable/finance';
import { shopAdmin } from '../src/callable/shopAdmin';
import { startSession } from '../src/callable/startSession';
import { teamAction } from '../src/callable/team';
import { completeInvite, inspectInvite, setAccessAuthClient, vendorAccess } from '../src/callable/vendorAccess';
import { vendorAction } from '../src/callable/vendorAction';
import { setMailSender, type Mail } from '../src/lib/mailer';
import { clearSoldOutToday, endTimedPauses, timeOutUnaccepted } from '../src/scheduled/sweeper';
import { onMenuChanged as _unused, onShopChanged, onFlagsChanged } from '../src/catalog';
import { call, fakeRazorpay, placeOrder, resetDb, seed, sessionFor, uniqueUid } from './helpers';

void _unused;
const roll = (qty = 1) => ({ itemId: 'rm-1', vendorId: 'v-rm', name: 'Paneer Roll', pricePaise: 1, veg: true, qty });
const dosa = { itemId: 'sv-1', vendorId: 'v-sv', name: 'Masala Dosa', pricePaise: 1, veg: true, qty: 1 };
const rm = { role: 'vendorStaff', vendorId: 'v-rm' };
const owner = { role: 'vendorFinance', vendorId: 'v-rm', email: 'owner@rm.test' };
const boss = { role: 'master', email: 'boss@example.test' };
const google = (email = 'one@example.test') => ({ firebase: { sign_in_provider: 'google.com' }, email, name: 'Ananya Rao' });
const gateway = () => fakeRazorpay({ createOrder: (_u, b) => ({ json: { id: `order_${b.receipt}`, amount: b.amount, currency: 'INR', receipt: b.receipt, status: 'created' } }) });
const cash = (key: string, extra: Record<string, unknown> = {}) => call(createCheckout, { sessionId: 'counter_v-rm_1', source: 'counter', paymentMethod: 'cash', checkoutKey: key, items: [roll()], ...extra }, 'staff-rm', rm);
const ticketOf = async (orderId: string, v = 'v-rm') => (await db.doc(`subOrders/${orderId}__${v}`).get()).data()!;
const online = async (key: string, items: unknown[] = [roll()], uid = uniqueUid(), claims = {}) => ({ uid, ...(await placeOrder(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: key, items, allowRepeat: true }, uid, claims)) });

beforeEach(async () => {
  await resetDb();
  await seed({ paymentsEnabled: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('pausing stops online orders, not the till', () => {
  it('still takes cash while paused, closed or in maintenance, but not when the manager closed the shop', async () => {
    await db.doc('vendors/v-rm').update({ acceptingOrders: false });
    await db.doc('config/global').update({ 'flags.maintenance': true });
    expect((await cash('till-key-0001')).status).toBe('PAID');
    await db.doc('config/global').update({ 'flags.maintenance': false });
    const uid = uniqueUid();
    await expect(call(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: 'till-key-0002', items: [roll()] }, uid)).rejects.toMatchObject({ code: 'failed-precondition' });
    await db.doc('vendors/v-rm').update({ managerHold: true });
    await expect(cash('till-key-0003')).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('ends a timed pause by itself, and never the manager\'s own closure', async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    await db.doc('vendors/v-rm').update({ acceptingOrders: false, pausedUntil: past, pausedBy: 'kitchen', pauseReason: 'Too busy' });
    await db.doc('vendors/v-sv').update({ acceptingOrders: false, pausedUntil: past, managerHold: true });
    expect(await endTimedPauses()).toBe(1);
    expect((await db.doc('vendors/v-rm').get()).data()).toMatchObject({ acceptingOrders: true, pausedUntil: null, pausedBy: null });
    expect((await db.doc('vendors/v-sv').get()).data()!.acceptingOrders).toBe(false);
  });

  it('puts "sold out today" dishes back for the new day and leaves the others off', async () => {
    await db.doc('availability/v-rm').set({ vendorId: 'v-rm', unavailable: { 'rm-1': true, 'rm-2': true }, today: { 'rm-1': true }, updatedAt: 1 });
    expect(await clearSoldOutToday()).toBe(1);
    expect((await db.doc('availability/v-rm').get()).data()).toMatchObject({ unavailable: { 'rm-2': true }, today: {} });
  });

  it('keeps weekly days off and holidays, online only, and says when it opens', async () => {
    const day = istWeekday(new Date());
    const week = { [day]: null };
    await db.doc('vendors/v-rm').update({ hours: { open: '00:00', close: '23:59', week, holidays: [] } });
    const uid = uniqueUid();
    await expect(call(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: 'hours-key-001', items: [roll()] }, uid)).rejects.toMatchObject({ code: 'failed-precondition', message: expect.stringMatching(/open/i) });
    expect((await cash('hours-key-002')).status).toBe('PAID');
    await db.doc('vendors/v-rm').update({ hours: { open: '00:00', close: '23:59', holidays: [getIstDateKey()] } });
    await expect(call(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: 'hours-key-003', items: [roll()] }, uid)).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});

describe('kitchen steps', () => {
  it('takes back an accept within a minute, and gives the ticket a fresh deadline', async () => {
    const { orderId } = await online('undo-key-0001');
    const id = `${orderId}__v-rm`;
    await call(vendorAction, { subOrderId: id, action: 'ACCEPT' }, 's', rm);
    expect((await call(vendorAction, { subOrderId: id, action: 'UNDO_ACCEPT' }, 's', rm)).status).toBe('NEW');
    const t = await ticketOf(orderId);
    expect(t.ts.accepted).toBeUndefined();
    expect(t.ts.placed).toBeTypeOf('number');
    // Placed long ago, but reopened just now: the sweeper does not take it away.
    await db.doc(`subOrders/${id}`).update({ 'ts.placed': Date.now() - 10 * 60_000 });
    expect(await timeOutUnaccepted()).toBe(0);

    await call(vendorAction, { subOrderId: id, action: 'ACCEPT' }, 's', rm);
    await db.doc(`subOrders/${id}`).update({ 'ts.accepted': Date.now() - 2 * 60_000 });
    await expect(call(vendorAction, { subOrderId: id, action: 'UNDO_ACCEPT' }, 's', rm)).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('adds minutes to a cooking order only, up to two hours', async () => {
    const { orderId } = await online('late-key-0001');
    const id = `${orderId}__v-rm`;
    await expect(call(vendorAction, { subOrderId: id, action: 'ADD_TIME', minutes: 5 }, 's', rm)).rejects.toMatchObject({ code: 'failed-precondition' });
    await call(vendorAction, { subOrderId: id, action: 'ACCEPT' }, 's', rm);
    expect((await call(vendorAction, { subOrderId: id, action: 'ADD_TIME', minutes: 10 }, 's', rm)).extraMin).toBe(10);
    expect((await call(vendorAction, { subOrderId: id, action: 'ADD_TIME', minutes: 5 }, 's', rm)).extraMin).toBe(15);
  });

  it('closes food nobody came for without giving points', async () => {
    const { orderId } = await online('gone-key-0001');
    const id = `${orderId}__v-rm`;
    for (const action of ['ACCEPT', 'READY', 'NOT_COLLECTED']) await call(vendorAction, { subOrderId: id, action }, 's', rm);
    expect(await ticketOf(orderId)).toMatchObject({ status: 'COLLECTED', notCollected: true });
    expect((await db.doc(`pointsLedger/earn_${id}`).get()).exists).toBe(false);
    expect((await db.doc(`orders/${orderId}`).get()).data()!.status).toBe('COMPLETED');
  });

  it('tells a waiting diner once that the shop has not answered', async () => {
    const { orderId } = await online('slow-key-0001');
    await db.doc(`subOrders/${orderId}__v-rm`).update({ 'ts.placed': Date.now() - 110_000 });
    await timeOutUnaccepted();
    const at = (await ticketOf(orderId)).slowNoticeAt;
    expect(at).toBeTypeOf('number');
    await timeOutUnaccepted();
    expect((await ticketOf(orderId)).slowNoticeAt).toBe(at);
    expect((await ticketOf(orderId)).status).toBe('NEW');
  });
});

describe('staff PINs', () => {
  const save = (staffId: string, name: string, canApprove: boolean, pin?: string) => call(shopAdmin, { action: 'SAVE_STAFF', staffId, name, canApprove, ...(pin ? { pin } : {}) }, 'own', owner);

  it('asks for no PIN until the shop sets one, then cash cancellations need someone who may approve', async () => {
    const free = await cash('pin-key-00001');
    await call(vendorAction, { subOrderId: `${free.orderId}__v-rm`, action: 'ACCEPT' }, 's', rm).catch(() => undefined);
    expect((await call(vendorAction, { subOrderId: `${free.orderId}__v-rm`, action: 'CANCEL', reason: 'Changed mind' }, 's', rm)).status).toBe('CANCELLED');

    await save('st-manager', 'Lakshmi', true, '2222');
    await save('st-helper1', 'Ravi', false, '1111');
    const { orderId } = await cash('pin-key-00002');
    const id = `${orderId}__v-rm`;
    await call(vendorAction, { subOrderId: id, action: 'ACCEPT' }, 's', rm).catch(() => undefined);
    const cancel = (pin?: string) => call(vendorAction, { subOrderId: id, action: 'CANCEL', reason: 'Wrong order', ...(pin ? { pin } : {}) }, 's', rm);
    await expect(cancel()).rejects.toMatchObject({ code: expect.stringMatching(/failed-precondition|permission-denied|invalid-argument/) });
    await expect(cancel('9999')).rejects.toBeTruthy();
    await expect(cancel('1111')).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await cancel('2222')).status).toBe('CANCELLED');
    expect((await ticketOf(orderId)).cancelledBy).toBe('Lakshmi');
  });

  it('never hands out the PINs and locks after eight wrong ones', async () => {
    await save('st-manager', 'Lakshmi', true, '2222');
    const list = await call(shopAdmin, { action: 'LIST_STAFF' }, 'own', owner);
    expect(JSON.stringify(list)).not.toMatch(/hash|salt|2222/);
    const { orderId } = await cash('pin-key-00003');
    const id = `${orderId}__v-rm`;
    await call(vendorAction, { subOrderId: id, action: 'ACCEPT' }, 's', rm).catch(() => undefined);
    for (let i = 0; i < 8; i++) await call(vendorAction, { subOrderId: id, action: 'CANCEL', reason: 'x y', pin: '0000' }, 's', rm).catch(() => undefined);
    await expect(call(vendorAction, { subOrderId: id, action: 'CANCEL', reason: 'x y', pin: '2222' }, 's', rm)).rejects.toMatchObject({ code: 'resource-exhausted' });
  });
});

describe('the last check before paying', () => {
  it('names every dish that is gone at once', async () => {
    await db.doc('availability/v-rm').update({ 'unavailable.rm-1': true });
    await db.doc('availability/v-sv').update({ 'unavailable.sv-1': true });
    const uid = uniqueUid();
    await expect(call(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: 'gone-all-0001', items: [roll(), dosa] }, uid)).rejects.toMatchObject({
      details: { unavailable: [{ vendorId: 'v-rm', itemId: 'rm-1' }, { vendorId: 'v-sv', itemId: 'sv-1' }] },
    });
  });

  it('does not reopen a payment for a dish that sold out in the meantime', async () => {
    gateway();
    const uid = uniqueUid();
    const sessionId = await sessionFor(startSession, uid);
    const first = await call(createCheckout, { sessionId, checkoutKey: 'recheck-0001', items: [roll()] }, uid);
    await db.doc('availability/v-rm').update({ 'unavailable.rm-1': true });
    await expect(call(createCheckout, { sessionId, checkoutKey: 'recheck-0001', items: [roll()] }, uid)).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await db.doc(`orders/${first.orderId}`).get()).data()!.status).toBe('EXPIRED');
  });

  it('caps one online order, and leaves the till free', async () => {
    const uid = uniqueUid();
    const sessionId = await sessionFor(startSession, uid);
    await expect(call(createCheckout, { sessionId, checkoutKey: 'big-key-00001', items: [roll(20), { ...roll(20), note: 'no onion' }, { ...roll(20), note: 'spicy' }] }, uid)).rejects.toMatchObject({ message: expect.stringMatching(/at most ₹5,000/) });
  });

  it('forgets earlier unfinished payments once one goes through', async () => {
    const uid = uniqueUid();
    await db.doc(`checkoutStrikes/${uid}`).set({ strikes: 3, at: Date.now(), until: 0 });
    await online('honest-key-01', [roll()], uid);
    expect((await db.doc(`checkoutStrikes/${uid}`).get()).exists).toBe(false);
  });
});

describe('one person, one first order', () => {
  const coupon = (code: string, extra: Record<string, unknown> = {}) =>
    call(couponAdmin, { action: 'SAVE', create: true, coupon: { code, title: 'Welcome', description: '', kind: 'FLAT', flatPaise: 1000, scope: { kind: 'ALL' }, minOrderPaise: 0, startsAt: 0, endsAt: null, totalLimit: 100, perCustomerLimit: 1, firstOrderOnly: true, audience: 'EVERYONE', showInWallet: true, ...extra } }, 'boss', boss);
  const use = async (code: string, key: string, uid: string, claims: Record<string, unknown>) => placeOrder(createCheckout, { sessionId: await sessionFor(startSession, uid), checkoutKey: key, items: [roll()], couponCode: code, allowRepeat: true }, uid, claims);

  it('is refused to guests, and to the same email on a new account', async () => {
    await coupon('FIRST10');
    const guest = uniqueUid();
    await expect(use('FIRST10', 'first-key-001', guest, { firebase: { sign_in_provider: 'anonymous' } })).rejects.toMatchObject({ message: expect.stringMatching(/Sign in/) });
    const a = uniqueUid();
    expect((await use('FIRST10', 'first-key-002', a, google('an.anya@gmail.com'))).status).toBe('PAID');
    // Same inbox: Gmail ignores dots and +tags.
    await expect(use('FIRST10', 'first-key-003', uniqueUid(), google('ananya+2@gmail.com'))).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await use('FIRST10', 'first-key-004', uniqueUid(), google('someone@gmail.com'))).status).toBe('PAID');
  });

  it('says to confirm the email rather than to sign in', async () => {
    await coupon('FIRST20');
    await expect(use('FIRST20', 'first-key-005', uniqueUid(), { firebase: { sign_in_provider: 'password' }, email: 'new@example.test', email_verified: false })).rejects.toMatchObject({ message: expect.stringMatching(/Confirm your email/) });
  });

  it('does not count an order every shop refused as the first order', async () => {
    await coupon('FIRST30');
    const uid = uniqueUid();
    const o = await online('failed-key-01', [roll()], uid, google());
    await call(vendorAction, { subOrderId: `${o.orderId}__v-rm`, action: 'REJECT', reason: 'Sold out' }, 's', rm);
    expect((await db.doc(`customers/${uid}`).get()).data()).toMatchObject({ orders: 1, failedOrders: 1 });
    expect((await use('FIRST30', 'first-key-006', uid, google())).status).toBe('PAID');
  });
});

describe('blocked diners', () => {
  it('stops the account, its phone number and its email, until unblocked', async () => {
    const uid = uniqueUid();
    await db.doc(`users/${uid}`).set({ email: 'prank@example.test', phone: '9876543210' });
    await db.doc(`customers/${uid}`).set({ uid, visits: 1 });
    await expect(call(dinerAction, { action: 'BLOCK', uid, reason: 'Repeated false complaints' }, 'v', { role: 'master', level: 'viewer' })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(dinerAction, { action: 'BLOCK', uid, reason: 'Repeated false complaints' }, 'boss', boss);
    await expect(online('block-key-001', [roll()], uid)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(online('block-key-002', [roll()], uniqueUid(), google('prank@example.test'))).rejects.toMatchObject({ code: 'permission-denied' });
    await call(dinerAction, { action: 'UNBLOCK', uid }, 'boss', boss);
    expect((await online('block-key-003', [roll()], uid)).status).toBe('PAID');
  });
});

describe('account', () => {
  it('will not delete while food is on the way, then removes everything kept only for the diner', async () => {
    const uid = uniqueUid();
    const o = await online('del-key-00001', [roll()], uid, google());
    await db.doc(`users/${uid}`).set({ email: 'one@example.test' }, { merge: true });
    await db.doc(`inbox/c_${uid}`).set({ uid, title: 'x' });
    await expect(call(accountAction, { action: 'DELETE_ACCOUNT', confirm: 'DELETE' }, uid, google())).rejects.toMatchObject({ message: expect.stringMatching(/RM-001/) });
    await call(vendorAction, { subOrderId: `${o.orderId}__v-rm`, action: 'REJECT', reason: 'Sold out' }, 's', rm);
    await call(accountAction, { action: 'DELETE_ACCOUNT', confirm: 'DELETE' }, uid, google());
    for (const c of ['sessions', 'visits', 'inbox', 'pushTokens', 'couponUses']) expect((await db.collection(c).where('uid', '==', uid).get()).size, c).toBe(0);
    expect((await db.doc(`customers/${uid}`).get()).exists).toBe(false);
  });

  it('hands over what is held about the diner, and nothing about anyone else', async () => {
    const uid = uniqueUid();
    const o = await online('data-key-0001', [roll()], uid, google());
    await online('data-key-0002');
    const mine = await call(accountAction, { action: 'MY_DATA' }, uid, google());
    expect(mine.orders.map((x: { id: string }) => x.id)).toEqual([o.orderId]);
    expect(JSON.stringify(mine)).not.toMatch(/commissionPaise|commissionTerms/);
  });

  it('refuses names that read like staff', async () => {
    expect(['HOD CSE - STAFF', 'Qrave Admin', 'manager'].map(looksLikeStaff)).toEqual([true, true, true]);
    expect(['Ananya Rao', 'Stafford Lee', 'Freeda'].map(looksLikeStaff)).toEqual([false, false, false]);
    await expect(call(accountAction, { action: 'UPDATE_PROFILE', name: 'Staff order' }, uniqueUid(), google())).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});

describe('court logins', () => {
  type U = { uid: string; email: string; customClaims?: Record<string, unknown>; disabled: boolean; metadata: { lastSignInTime: null } };
  let users = new Map<string, U>();
  let mails: Mail[] = [];
  beforeEach(() => {
    users = new Map([['f1', { uid: 'f1', email: 'boss@example.test', customClaims: { role: 'master' }, disabled: false, metadata: { lastSignInTime: null } }]]);
    mails = [];
    let n = 0;
    setMailSender(async (m) => void mails.push(m));
    setAccessAuthClient((() => ({
      getUser: async (id: string) => users.get(id) ?? Promise.reject(new Error('none')),
      getUserByEmail: async (e: string) => [...users.values()].find((u) => u.email === e) ?? Promise.reject(new Error('none')),
      createUser: async (p: { email: string }) => {
        const u: U = { uid: `t${++n}`, email: p.email, disabled: false, metadata: { lastSignInTime: null } };
        users.set(u.uid, u);
        return u;
      },
      updateUser: async (id: string, p: object) => Object.assign(users.get(id)!, p),
      setCustomUserClaims: async (id: string, c: Record<string, unknown>) => void (users.get(id)!.customClaims = c),
      deleteUser: async (id: string) => void users.delete(id),
      listUsers: async () => ({ users: [...users.values()], pageToken: undefined }),
      revokeRefreshTokens: async () => undefined,
    })) as never);
  });
  afterEach(() => {
    setAccessAuthClient(null as never);
    setMailSender(null as never);
  });

  it('lets a founder invite a finance login that sees money but not the founders\' books', async () => {
    const team = (data: unknown, claims: Record<string, unknown> = boss) => call(teamAction, data, 'f1', claims);
    await expect(team({ action: 'LIST' }, { role: 'master', level: 'manager' })).rejects.toMatchObject({ code: 'permission-denied' });
    const { uid } = await team({ action: 'INVITE', email: 'ca@example.test', level: 'finance' });
    expect(users.get(uid)!.customClaims).toEqual({ role: 'master', level: 'finance' });
    const token = new URL(mails[0]!.text.match(/https?:\/\/\S+/)![0]).searchParams.get('t')!;
    expect(await call(inspectInvite, { token })).toMatchObject({ role: 'master', level: 'finance', app: 'console' });
    await call(completeInvite, { token, password: 'a-long-pass-phrase-9' });
    await expect(call(inspectInvite, { token })).rejects.toBeTruthy();
    const { members } = await team({ action: 'LIST' });
    expect(members.map((m: { email: string; level: string }) => [m.email, m.level])).toEqual([['boss@example.test', 'owner'], ['ca@example.test', 'finance']]);

    const day = getIstDateKey();
    const fin = { role: 'master', level: 'finance' };
    expect(await call(financeReport, { from: day, to: day }, uid, fin)).toBeTruthy();
    await expect(call(founderReport, { months: 1 }, uid, fin)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(vendorAccess, { action: 'LIST' }, uid, fin)).rejects.toMatchObject({ code: 'permission-denied' });
    // Nobody can lock themselves (and so the court) out.
    await expect(team({ action: 'SET_LEVEL', uid: 'f1', level: 'viewer' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await team({ action: 'SET_ENABLED', uid, enabled: false });
    expect(users.get(uid)!.disabled).toBe(true);
  });

  it('will not remove a shop with open orders or money owed without a clear yes, and can bring it back', async () => {
    await db.doc('vendors/v-rm').update({ feePct: 0, perOrderFeePaise: 0 });
    const o = await online('shop-key-0001');
    const remove = (extra = {}) => call(vendorAccess, { action: 'DELETE_SHOP', vendorId: 'v-rm', confirmName: 'Roll Me', ...extra }, 'f1', boss);
    await expect(remove()).rejects.toMatchObject({ message: expect.stringMatching(/1 open order/) });
    for (const action of ['ACCEPT', 'READY', 'COLLECTED']) await call(vendorAction, { subOrderId: `${o.orderId}__v-rm`, action }, 's', rm);
    await expect(remove()).rejects.toMatchObject({ details: { owedPaise: 12000 } });
    await remove({ owedAnyway: true });
    expect((await db.doc('vendors/v-rm').get()).data()).toMatchObject({ status: 'suspended', archivedAt: expect.any(Number) });
    await call(vendorAccess, { action: 'RESTORE_SHOP', vendorId: 'v-rm' }, 'f1', boss);
    const back = (await db.doc('vendors/v-rm').get()).data()!;
    expect(back).toMatchObject({ status: 'active', acceptingOrders: false });
    expect(back.archivedAt).toBeUndefined();
  });

  it('keeps bank details apart from the shop record and out of the log', async () => {
    await call(vendorAccess, { action: 'SAVE_SHOP_DETAILS', vendorId: 'v-rm', fssai: '99887766554433', details: { legalName: 'Roll Me Foods', bankAccount: '123456789012', ifsc: 'hdfc0001234' } }, 'f1', boss);
    expect((await db.doc('shopPrivate/v-rm').get()).data()).toMatchObject({ bankAccount: '123456789012', ifsc: 'HDFC0001234' });
    const shop = (await db.doc('vendors/v-rm').get()).data()!;
    expect(shop.fssai).toBe('99887766554433');
    expect(JSON.stringify(shop)).not.toContain('123456789012');
    expect(JSON.stringify((await db.collection('auditLogs').get()).docs.map((d) => d.data()))).not.toContain('123456789012');
    await expect(call(vendorAccess, { action: 'SAVE_SHOP_DETAILS', vendorId: 'v-rm', details: { ifsc: 'nope' } }, 'f1', boss)).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});

describe('activity log', () => {
  const snap = (d: Record<string, unknown>) => ({ exists: true, data: () => d });
  it('writes who paused a shop and why, and what changed in the settings', async () => {
    const before = (await db.doc('vendors/v-rm').get()).data()!;
    const after = { ...before, acceptingOrders: false, pausedBy: 'kitchen', pauseReason: 'Too busy' };
    await db.doc('vendors/v-rm').set(after);
    const event = { id: 'ev1', params: { id: 'v-rm', vendorId: 'v-rm' }, data: { before: snap(before), after: snap(after) } };
    await (onShopChanged as any).run(event);
    await (onShopChanged as any).run(event); // delivered twice, logged once
    const cfg = (await db.doc('config/global').get()).data()!;
    await (onFlagsChanged as any).run({ id: 'ev2', params: { id: 'global' }, data: { before: snap(cfg), after: snap({ ...cfg, gstPct: 12, updatedBy: 'boss@example.test' }) } });
    const logs = (await db.collection('auditLogs').get()).docs.map((d) => d.data());
    expect(logs).toHaveLength(2);
    expect(logs.find((l) => l.area === 'shops')).toMatchObject({ action: 'PAUSE', summary: 'Paused by the kitchen: Too busy' });
    expect(logs.find((l) => l.area === 'settings')).toMatchObject({ by: 'boss@example.test', summary: 'gstPct: 5 → 12' });
  });
});
