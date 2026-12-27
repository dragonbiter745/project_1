import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

let env: RulesTestEnvironment;

beforeAll(async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-foodcourt-rules',
    firestore: { rules: readFileSync(resolve(__dirname, '../../firebase/firestore.rules'), 'utf8'), host: host!, port: Number(port) },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tables/tbl-14'), { label: 'T-14', active: true, qrToken: 'secret-token-abcdefghijk' });
    await setDoc(doc(db, 'vendors/v-rm'), { name: 'Roll Me', acceptingOrders: true, defaultPrepMin: 10, status: 'active', feePct: 3 });
    await setDoc(doc(db, 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 1 });
    await setDoc(doc(db, 'menus/v-rm'), { vendorId: 'v-rm', version: 1, categories: [] });
    await setDoc(doc(db, 'venues/venue-reva'), { name: 'Court' });
    await setDoc(doc(db, 'publicCatalog/status'), { v: 'x' });
    await setDoc(doc(db, 'orders/o1'), { uid: 'alice', totals: { totalPaise: 100 } });
    await setDoc(doc(db, 'subOrders/o1__v-rm'), { uid: 'alice', orderId: 'o1', vendorId: 'v-rm', dateKey: '2026-10-20', status: 'NEW' });
    await setDoc(doc(db, 'config/global'), { flags: { maintenance: false } });
  });
});

const diner = (uid = 'alice') => env.authenticatedContext(uid).firestore();
const staff = (vendorId = 'v-rm') => env.authenticatedContext(`staff-${vendorId}`, { role: 'vendorStaff', vendorId }).firestore();
const master = () => env.authenticatedContext('boss', { role: 'master', email: 'boss@qrave.in' }).firestore();

describe('firestore.rules', () => {
  it('keeps the consent log server-written: diners and kitchens can neither read nor forge it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'consentLog/c1'), { uid: 'alice', purpose: 'terms', granted: true, version: 'v', at: 1, source: 'google.com' }));
    await assertFails(getDoc(doc(diner(), 'consentLog/c1')));
    await assertFails(setDoc(doc(diner(), 'consentLog/c2'), { uid: 'alice', purpose: 'offers', granted: true, version: 'v', at: 2, source: 'settings' }));
    await assertFails(getDoc(doc(staff(), 'consentLog/c1')));
    await assertSucceeds(getDoc(doc(master(), 'consentLog/c1')));
    await assertFails(setDoc(doc(master(), 'consentLog/c3'), { uid: 'alice' }));
  });

  it('has no tables collection any more: nobody can read or write one, not even the master', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'tables/tbl-14')));
    await assertFails(getDoc(doc(diner(), 'tables/tbl-14')));
    await assertFails(getDocs(collection(diner(), 'tables')));
    await assertFails(getDoc(doc(master(), 'tables/tbl-14')));
    await assertFails(setDoc(doc(master(), 'tables/tbl-99'), { label: 'T-99', active: true }));
  });

  it('lets diners read only their own orders and tickets', async () => {
    await assertSucceeds(getDoc(doc(diner(), 'orders/o1')));
    await assertSucceeds(getDocs(query(collection(diner(), 'subOrders'), where('uid', '==', 'alice'), where('orderId', '==', 'o1'))));
    await assertFails(getDoc(doc(diner('mallory'), 'orders/o1')));
    await assertFails(getDoc(doc(diner('mallory'), 'subOrders/o1__v-rm')));
  });

  it('lets only the court manager reopen a shop the manager closed', async () => {
    const owner = env.authenticatedContext('owner', { role: 'vendorAdmin', vendorId: 'v-rm' }).firestore();
    const finance = env.authenticatedContext('fin', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertSucceeds(updateDoc(doc(master(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: null, managerHold: true, updatedAt: 5 }));
    for (const db of [staff(), owner, finance]) {
      await assertFails(updateDoc(doc(db, 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: null, updatedAt: 6 }));
      await assertFails(updateDoc(doc(db, 'vendors/v-rm'), { managerHold: false }));
      await assertFails(updateDoc(doc(db, 'vendors/v-rm'), { acceptingOrders: true, managerHold: false }));
    }
    await assertSucceeds(updateDoc(doc(master(), 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: null, managerHold: false, updatedAt: 7 }));
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: null, updatedAt: 8 }));
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: null, updatedAt: 9 }));
  });

  it('scopes kitchens to their own shop', async () => {
    await assertSucceeds(getDocs(query(collection(staff(), 'subOrders'), where('vendorId', '==', 'v-rm'), where('dateKey', '==', '2026-10-20'))));
    await assertFails(getDocs(query(collection(staff('v-sv'), 'subOrders'), where('vendorId', '==', 'v-rm'))));
  });

  it('never lets a client write orders, tickets, sessions or issues', async () => {
    await assertFails(setDoc(doc(diner(), 'orders/o2'), { uid: 'alice' }));
    await assertFails(updateDoc(doc(diner(), 'subOrders/o1__v-rm'), { status: 'COLLECTED' }));
    await assertFails(updateDoc(doc(staff(), 'subOrders/o1__v-rm'), { status: 'COLLECTED' }));
    await assertFails(setDoc(doc(diner(), 'sessions/s1'), { uid: 'alice' }));
    await assertFails(setDoc(doc(diner(), 'issues/i1'), { text: 'spam' }));
    await assertFails(setDoc(doc(diner(), 'rateLimits/x'), { n: 0 }));
  });

  it('never lets staff write orders directly, counter orders included (createCheckout makes them)', async () => {
    await assertFails(
      setDoc(doc(staff('v-rm'), 'orders/counter-1'), {
        source: 'counter',
        vendorId: 'v-rm',
        createdBy: 'staff-v-rm',
        paymentMethod: 'cash',
        status: 'PAID',
        totals: { totalPaise: 500 },
      })
    );
    await assertFails(setDoc(doc(staff('v-sv'), 'orders/counter-2'), { source: 'counter', vendorId: 'v-rm', createdBy: 'staff-v-sv' }));
    await assertFails(setDoc(doc(diner(), 'orders/counter-3'), { source: 'counter', vendorId: 'v-rm', createdBy: 'alice' }));
  });

  it('lets a kitchen toggle its own stock and pause, nothing more', async () => {
    await assertSucceeds(setDoc(doc(staff(), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: { 'rm-1': true }, updatedAt: 2 }));
    await assertFails(setDoc(doc(staff('v-sv'), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 2 }));
    await assertFails(setDoc(doc(staff(), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 2, extra: 1 }));
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: '2026-10-20T13:00:00Z' }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { feePct: 0 }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { defaultPrepMin: 999 }));
    // pausedUntil and updatedAt are typed: the master and kitchen screens render them.
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: null, updatedAt: 5 }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: { boom: 1 } }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: 'x'.repeat(41) }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, updatedAt: 'soon' }));
  });

  it("lets a shop's finance login read its own money, nothing else, and write nothing", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'payouts/p1'), { vendorId: 'v-rm', amountPaise: 500, status: 'RECORDED' });
      await setDoc(doc(ctx.firestore(), 'payouts/p2'), { vendorId: 'v-sv', amountPaise: 700, status: 'RECORDED' });
    });
    const fin = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertSucceeds(getDoc(doc(fin, 'subOrders/o1__v-rm')));
    await assertSucceeds(getDocs(query(collection(fin, 'payouts'), where('vendorId', '==', 'v-rm'))));
    await assertFails(getDoc(doc(fin, 'payouts/p2')));
    await assertFails(getDocs(collection(fin, 'payouts')));
    await assertFails(getDoc(doc(fin, 'orders/o1')));
    await assertFails(getDoc(doc(fin, 'tables/tbl-14')));
    await assertFails(setDoc(doc(fin, 'payouts/p3'), { vendorId: 'v-rm', amountPaise: 1 }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { feePct: 0 }));
    // A kitchen login of the same shop never sees money records.
    await assertFails(getDoc(doc(staff(), 'payouts/p1')));
    await assertFails(getDoc(doc(diner(), 'payouts/p1')));
    await assertSucceeds(getDoc(doc(master(), 'payouts/p2')));
    await assertFails(updateDoc(doc(master(), 'payouts/p1'), { amountPaise: 1 }));
    await assertFails(getDoc(doc(env.authenticatedContext('old', { role: 'finance' }).firestore(), 'orders/o1')));
  });

  it('keeps the founder books to the court manager', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'founderLedger/f1'), { kind: 'CAPITAL', amountPaise: 100, status: 'RECORDED' }));
    await assertSucceeds(getDoc(doc(master(), 'founderLedger/f1')));
    await assertFails(getDoc(doc(staff(), 'founderLedger/f1')));
    await assertFails(getDoc(doc(env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore(), 'founderLedger/f1')));
    await assertFails(getDoc(doc(diner(), 'founders/partners')));
    await assertFails(setDoc(doc(master(), 'founderLedger/f2'), { kind: 'DRAWING', amountPaise: 1 }));
  });

  it('shows customer analytics to the court manager and a diner only their own summary', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'customers/alice'), { uid: 'alice', visits: 3, orders: 2, lastSeenAt: 1 });
      await setDoc(doc(ctx.firestore(), 'visits/alice_2026-10-20'), { uid: 'alice', dateKey: '2026-10-20', first: true });
    });
    await assertSucceeds(getDoc(doc(master(), 'customers/alice')));
    await assertSucceeds(getDocs(collection(master(), 'customers')));
    await assertSucceeds(getDoc(doc(diner(), 'customers/alice')));
    await assertFails(getDoc(doc(diner('bob'), 'customers/alice')));
    await assertFails(getDocs(collection(diner(), 'customers')));
    await assertFails(getDoc(doc(staff(), 'customers/alice')));
    await assertFails(setDoc(doc(diner(), 'customers/alice'), { visits: 999 }));
    await assertFails(setDoc(doc(master(), 'customers/alice'), { visits: 999 }));
    await assertSucceeds(getDoc(doc(master(), 'visits/alice_2026-10-20')));
    await assertFails(getDoc(doc(diner(), 'visits/alice_2026-10-20')));
  });

  it('keeps coupon terms and usage away from diners and kitchens', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'coupons/SECRET50'), { code: 'SECRET50', showInWallet: false, active: true });
      await setDoc(doc(ctx.firestore(), 'couponUses/SECRET50_alice'), { count: 1 });
      await setDoc(doc(ctx.firestore(), 'couponHolds/SECRET50_alice'), { orderId: 'o1' });
    });
    await assertSucceeds(getDoc(doc(master(), 'coupons/SECRET50')));
    await assertFails(getDoc(doc(diner(), 'coupons/SECRET50')));
    await assertFails(getDocs(collection(diner(), 'coupons')));
    await assertFails(getDoc(doc(staff(), 'coupons/SECRET50')));
    await assertFails(setDoc(doc(master(), 'coupons/FREE'), { code: 'FREE', flatPaise: 100000 }));
    await assertFails(updateDoc(doc(master(), 'coupons/SECRET50'), { usedCount: 0 }));
    await assertFails(getDoc(doc(diner(), 'couponUses/SECRET50_alice')));
    await assertFails(getDoc(doc(master(), 'couponHolds/SECRET50_alice')));
  });

  it("lets a diner read and mark only their own inbox, and keeps tokens and campaigns server-side", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'inbox/c1_alice'), { uid: 'alice', campaignId: 'c1', title: 'Hi', body: 'Offer', createdAt: 1 });
      await setDoc(doc(db, 'pushTokens/t1'), { uid: 'alice', token: 'secret' });
      await setDoc(doc(db, 'campaigns/c1'), { title: 'Hi', status: 'SENT' });
      await setDoc(doc(db, 'announcements/a1'), { title: 'Gas check', audience: ['ALL'], createdAt: 1 });
    });
    await assertSucceeds(getDoc(doc(diner(), 'inbox/c1_alice')));
    await assertSucceeds(getDocs(query(collection(diner(), 'inbox'), where('uid', '==', 'alice'))));
    await assertFails(getDoc(doc(diner('bob'), 'inbox/c1_alice')));
    await assertSucceeds(updateDoc(doc(diner(), 'inbox/c1_alice'), { readAt: 5 }));
    await assertFails(updateDoc(doc(diner(), 'inbox/c1_alice'), { title: 'Free food' }));
    await assertFails(updateDoc(doc(diner('bob'), 'inbox/c1_alice'), { readAt: 6 }));
    await assertFails(setDoc(doc(diner(), 'inbox/c2_alice'), { uid: 'alice', title: 'Fake' }));
    await assertFails(getDoc(doc(diner(), 'pushTokens/t1')));
    await assertFails(getDoc(doc(master(), 'pushTokens/t1')));
    await assertFails(getDoc(doc(diner(), 'campaigns/c1')));
    await assertSucceeds(getDoc(doc(master(), 'campaigns/c1')));
    await assertSucceeds(getDoc(doc(staff(), 'announcements/a1')));
    await assertFails(getDoc(doc(diner(), 'announcements/a1')));
  });

  it('keeps menus and global config master-only', async () => {
    await assertFails(setDoc(doc(staff(), 'menus/v-rm'), { categories: [] }));
    // The shop admin login edits its menu and settings only through the shopAdmin callable.
    const owner = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertFails(setDoc(doc(owner, 'menus/v-rm'), { categories: [] }));
    await assertFails(updateDoc(doc(owner, 'vendors/v-rm'), { defaultPrepMin: 5 }));
    // (The shop admin login may flip its own stock and pause its own shop: covered by its own test below.)
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/global')));
    await assertSucceeds(getDoc(doc(staff(), 'config/global')));
    await assertFails(updateDoc(doc(staff(), 'config/global'), { 'flags.maintenance': true }));
    // The manager's own name goes on every change, and a slip of the finger is refused.
    const good = { gstPct: 5, taxInclusive: true, platformFeePaise: 100, updatedBy: 'boss@qrave.in' };
    await assertSucceeds(updateDoc(doc(master(), 'config/global'), { ...good, 'flags.maintenance': true }));
    await assertFails(updateDoc(doc(master(), 'config/global'), { ...good, updatedBy: 'someone@else.in' }));
    await assertFails(updateDoc(doc(master(), 'config/global'), { gstPct: 50 }));
    await assertFails(updateDoc(doc(master(), 'config/global'), { platformFeePaise: 1.5 }));
    await assertFails(setDoc(doc(master(), 'config/notice'), { title: 'x' }));
  });

  it('lets a kitchen send only its own heartbeat, stamped with the server clock', async () => {
    const { serverTimestamp, deleteDoc } = await import('firebase/firestore');
    await assertSucceeds(setDoc(doc(staff(), 'presence/v-rm'), { vendorId: 'v-rm', at: serverTimestamp() }));
    // Another shop's beat, a made-up time, or extra fields are refused.
    await assertFails(setDoc(doc(staff('v-sv'), 'presence/v-rm'), { vendorId: 'v-rm', at: serverTimestamp() }));
    await assertFails(setDoc(doc(staff(), 'presence/v-rm'), { vendorId: 'v-rm', at: new Date(Date.now() + 3600_000) }));
    await assertFails(setDoc(doc(staff(), 'presence/v-rm'), { vendorId: 'v-rm', at: serverTimestamp(), note: 'x' }));
    await assertFails(setDoc(doc(diner(), 'presence/v-rm'), { vendorId: 'v-rm', at: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(master(), 'presence/v-rm')));
    await assertFails(deleteDoc(doc(staff(), 'presence/v-rm')));
  });

  it('never deletes a shop from a client, even the master (removal archives through the function)', async () => {
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(doc(master(), 'vendors/v-rm')));
    await assertFails(deleteDoc(doc(staff(), 'vendors/v-rm')));
  });

  it("shows a kitchen only announcements for every shop or for its own", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'announcements/all'), { title: 'All', audience: ['ALL'], createdAt: 1 });
      await setDoc(doc(db, 'announcements/mine'), { title: 'Mine', audience: ['v-rm'], createdAt: 1 });
      await setDoc(doc(db, 'announcements/theirs'), { title: 'Theirs', audience: ['v-sv'], createdAt: 1 });
    });
    await assertSucceeds(getDoc(doc(staff(), 'announcements/all')));
    await assertSucceeds(getDoc(doc(staff(), 'announcements/mine')));
    await assertFails(getDoc(doc(staff(), 'announcements/theirs')));
    const { orderBy, limit } = await import('firebase/firestore');
    await assertSucceeds(getDocs(query(collection(staff(), 'announcements'), where('audience', 'array-contains-any', ['ALL', 'v-rm']), orderBy('createdAt', 'desc'), limit(5))));
  });

  it('keeps money reports, disputes and server bookkeeping away from clients', async () => {
    for (const path of ['settlementReports/2026-11-11', 'disputes/d1', 'ops/sweeper']) {
      await assertFails(getDoc(doc(staff(), path)));
      await assertFails(getDoc(doc(diner(), path)));
      await assertSucceeds(getDoc(doc(master(), path)));
      await assertFails(setDoc(doc(master(), path), { x: 1 }));
    }
    for (const path of ['checkoutLocks/k', 'checkoutStrikes/u1', 'payoutRefs/r']) {
      await assertFails(getDoc(doc(master(), path)));
      await assertFails(setDoc(doc(diner(), path), { x: 1 }));
    }
  });

  it('lets a kitchen read its open tickets from any day (the board query)', async () => {
    await assertSucceeds(getDocs(query(collection(staff(), 'subOrders'), where('vendorId', '==', 'v-rm'), where('status', 'in', ['NEW', 'ACCEPTED', 'PREPARING', 'READY']))));
    await assertFails(getDocs(query(collection(staff(), 'subOrders'), where('status', 'in', ['NEW']))));
  });

  it('keeps the shop catalogue off the public internet, because every read is billed to the project', async () => {
    const nobody = env.unauthenticatedContext().firestore();
    for (const ctx of [nobody, diner()]) {
      await assertFails(getDoc(doc(ctx, 'vendors/v-rm')));
      await assertFails(getDocs(collection(ctx, 'vendors')));
      await assertFails(getDocs(query(collection(ctx, 'vendors'), where('status', '==', 'active'))));
      await assertFails(getDoc(doc(ctx, 'menus/v-rm')));
      await assertFails(getDoc(doc(ctx, 'availability/v-rm')));
      await assertFails(getDoc(doc(ctx, 'config/global')));
      await assertFails(getDoc(doc(ctx, 'venues/venue-reva')));
    }
    // A kitchen sees its own shop only; a shop admin the same; the court manager everything.
    await assertSucceeds(getDoc(doc(staff(), 'vendors/v-rm')));
    await assertSucceeds(getDoc(doc(staff(), 'menus/v-rm')));
    await assertSucceeds(getDoc(doc(staff(), 'availability/v-rm')));
    await assertFails(getDoc(doc(staff('v-sv'), 'menus/v-rm')));
    await assertFails(getDoc(doc(staff('v-sv'), 'vendors/v-rm')));
    await assertFails(getDocs(collection(staff(), 'vendors')));
    const fin = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertSucceeds(getDoc(doc(fin, 'menus/v-rm')));
    await assertSucceeds(getDoc(doc(fin, 'config/global')));
    await assertFails(getDoc(doc(fin, 'menus/v-sv')));
    await assertSucceeds(getDocs(query(collection(master(), 'vendors'), where('status', 'in', ['active', 'inactive', 'suspended']))));
    await assertSucceeds(getDoc(doc(master(), 'venues/venue-reva')));
    // The cached copy the /api endpoints serve is for the server alone.
    for (const ctx of [nobody, diner(), staff(), master()]) {
      await assertFails(getDoc(doc(ctx, 'publicCatalog/status')));
      await assertFails(setDoc(doc(ctx, 'publicCatalog/status'), { v: 'hacked' }));
    }
  });
  it('keeps company inventory and its history to the Qrave team, with a checked shape', async () => {
    const item = { id: 'inv1', name: 'Kitchen tablet', detail: '10 inch', kind: 'device', venueId: 'venue-reva', inUse: 1, spare: 2, reorderAt: 1, unitCostPaise: 950000, updatedAt: 1 };
    await assertSucceeds(setDoc(doc(master(), 'inventory/inv1'), item));
    await assertSucceeds(getDoc(doc(master(), 'inventory/inv1')));
    await assertFails(getDoc(doc(staff(), 'inventory/inv1')));
    await assertFails(getDoc(doc(diner(), 'inventory/inv1')));
    await assertFails(setDoc(doc(staff(), 'inventory/inv2'), { ...item, id: 'inv2' }));
    // Wrong shapes: negative stock, a stray field, an id that does not match the document.
    await assertFails(setDoc(doc(master(), 'inventory/inv3'), { ...item, id: 'inv3', spare: -1 }));
    await assertFails(setDoc(doc(master(), 'inventory/inv4'), { ...item, id: 'inv4', price: 5 }));
    await assertFails(setDoc(doc(master(), 'inventory/inv5'), { ...item, id: 'other' }));
    await assertFails(setDoc(doc(master(), 'inventory/inv6'), { ...item, id: 'inv6', kind: 'car' }));

    const entry = { id: 'log1', itemId: 'inv1', itemName: 'Kitchen tablet', spareDelta: -1, inUseDelta: 1, note: 'Taamara', at: 2, by: 'boss@qrave.in' };
    await assertSucceeds(setDoc(doc(master(), 'inventoryLog/log1'), entry));
    await assertFails(setDoc(doc(master(), 'inventoryLog/log2'), { ...entry, id: 'log2', by: 'someone@else.in' }));
    await assertFails(updateDoc(doc(master(), 'inventoryLog/log1'), { note: 'changed' }));
    await assertFails(getDoc(doc(staff(), 'inventoryLog/log1')));
  });

  it('lets only the Qrave team add a campus or tick its launch steps', async () => {
    await assertSucceeds(setDoc(doc(master(), 'venues/venue-new'), { name: 'New campus', status: 'draft', launch: {} }));
    await assertSucceeds(updateDoc(doc(master(), 'venues/venue-new'), { 'launch.deal': true }));
    await assertFails(updateDoc(doc(staff(), 'venues/venue-new'), { status: 'live' }));
    await assertFails(setDoc(doc(diner(), 'venues/venue-x'), { name: 'x' }));
  });

  it('lets a shop admin login pause its own shop and flip stock, and nothing else', async () => {
    const fin = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    const other = env.authenticatedContext('fin-sv', { role: 'vendorFinance', vendorId: 'v-sv' }).firestore();
    await assertSucceeds(updateDoc(doc(fin, 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: null, updatedAt: 5 }));
    await assertSucceeds(updateDoc(doc(fin, 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: '2026-12-10T10:00:00.000Z', updatedAt: 6 }));
    // Not the money terms, the name, the status, or the special (that goes through shopAdmin).
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { feePct: 0 }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { name: 'Free Food', acceptingOrders: true }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { status: 'suspended' }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { special: { itemId: 'x', setAt: 1 } }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { acceptingOrders: 'yes' }));
    // Not another shop's.
    await assertFails(updateDoc(doc(other, 'vendors/v-rm'), { acceptingOrders: false, updatedAt: 7 }));
    // Stock: its own map only.
    await assertSucceeds(setDoc(doc(fin, 'availability/v-rm'), { vendorId: 'v-rm', unavailable: { 'rm-1': true }, updatedAt: 8 }));
    await assertFails(setDoc(doc(fin, 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 9, extra: 1 }));
    await assertFails(setDoc(doc(other, 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 9 }));
    await assertFails(setDoc(doc(diner(), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, updatedAt: 9 }));
  });

  it("lets a shop admin read the problems reported on its own tickets, not other shops' or a diner's", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'issues/i1'), { orderId: 'o1', subOrderId: 'o1__v-rm', vendorId: 'v-rm', reason: 'cold', uid: 'alice', status: 'open', createdAt: 1 });
      await setDoc(doc(db, 'issues/i2'), { orderId: 'o2', subOrderId: 'o2__v-sv', vendorId: 'v-sv', reason: 'late', uid: 'bob', status: 'open', createdAt: 2 });
      await setDoc(doc(db, 'issues/i3'), { orderId: 'o3', subOrderId: null, vendorId: null, reason: 'chargeback', uid: null, status: 'open', createdAt: 3 });
    });
    const fin = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertSucceeds(getDoc(doc(fin, 'issues/i1')));
    await assertSucceeds(getDocs(query(collection(fin, 'issues'), where('vendorId', '==', 'v-rm'))));
    await assertFails(getDoc(doc(fin, 'issues/i2')));
    await assertFails(getDoc(doc(fin, 'issues/i3')));
    await assertFails(getDocs(collection(fin, 'issues')));
    await assertFails(getDoc(doc(diner('alice'), 'issues/i1')));
    // The kitchen of that shop too, and nobody else's.
    await assertSucceeds(getDoc(doc(staff(), 'issues/i1')));
    await assertFails(getDoc(doc(staff(), 'issues/i2')));
    await assertFails(getDoc(doc(staff(), 'issues/i3')));
    await assertFails(updateDoc(doc(staff(), 'issues/i1'), { status: 'resolved' }));
    await assertFails(updateDoc(doc(fin, 'issues/i1'), { status: 'resolved' }));
    await assertSucceeds(getDoc(doc(master(), 'issues/i1')));
  });

  it('gives each court login only its own part of the console', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'founderLedger/f1'), { amountPaise: 1 });
      await setDoc(doc(db, 'payouts/p1'), { vendorId: 'v-rm', amountPaise: 1 });
      await setDoc(doc(db, 'customers/alice'), { uid: 'alice' });
      await setDoc(doc(db, 'shopPrivate/v-rm'), { bankAccount: '123456789' });
      await setDoc(doc(db, 'staffPins/v-rm'), { x: 1 });
      await setDoc(doc(db, 'blockedDiners/u_a'), { x: 1 });
    });
    const as = (level: string) => env.authenticatedContext(level, { role: 'master', level, email: `${level}@qrave.in` }).firestore();
    const can: Record<string, string[]> = {
      'founderLedger/f1': ['owner'],
      'payouts/p1': ['owner', 'finance', 'viewer'],
      'customers/alice': ['owner', 'manager'],
      'orders/o1': ['owner', 'manager', 'finance'],
      'subOrders/o1__v-rm': ['owner', 'manager', 'finance', 'viewer'],
      'shopPrivate/v-rm': ['owner', 'manager', 'finance'],
      'staffPins/v-rm': [],
      'blockedDiners/u_a': [],
    };
    for (const [path, who] of Object.entries(can)) for (const l of ['owner', 'manager', 'finance', 'viewer']) await (who.includes(l) ? assertSucceeds : assertFails)(getDoc(doc(as(l), path)));
    // Changing the court is for the founder and the manager; an unknown level gets nothing extra.
    for (const l of ['finance', 'viewer', 'made-up']) {
      await assertFails(updateDoc(doc(as(l), 'vendors/v-rm'), { acceptingOrders: false }));
      await assertFails(setDoc(doc(as(l), 'menus/v-rm'), { categories: [] }));
    }
    await assertSucceeds(updateDoc(doc(as('manager'), 'vendors/v-rm'), { acceptingOrders: false }));
    // The shop's owner login sees its own bank details; its kitchen and diners never do.
    await assertSucceeds(getDoc(doc(env.authenticatedContext('f', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore(), 'shopPrivate/v-rm')));
    await assertFails(getDoc(doc(env.authenticatedContext('f', { role: 'vendorFinance', vendorId: 'v-sv' }).firestore(), 'shopPrivate/v-rm')));
    await assertFails(getDoc(doc(staff(), 'shopPrivate/v-rm')));
    await assertFails(getDoc(doc(diner(), 'shopPrivate/v-rm')));
  });

  it('lets a shop say why it paused, but only in its own name', async () => {
    const fin = env.authenticatedContext('fin-rm', { role: 'vendorFinance', vendorId: 'v-rm' }).firestore();
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: false, pausedUntil: null, pausedBy: 'kitchen', pauseReason: 'Too busy', updatedAt: 2 }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { pausedBy: 'manager' }));
    await assertFails(updateDoc(doc(staff(), 'vendors/v-rm'), { pauseReason: 'x'.repeat(81) }));
    await assertSucceeds(updateDoc(doc(fin, 'vendors/v-rm'), { pausedBy: 'owner', pauseReason: null, updatedAt: 3 }));
    await assertFails(updateDoc(doc(fin, 'vendors/v-rm'), { pausedBy: 'kitchen' }));
    await assertSucceeds(updateDoc(doc(staff(), 'vendors/v-rm'), { acceptingOrders: true, pausedUntil: null, pausedBy: null, pauseReason: null, updatedAt: 4 }));
    // Sold out for today only is its own list.
    await assertSucceeds(setDoc(doc(staff(), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: { a: true }, today: { a: true }, updatedAt: 5 }));
    await assertFails(setDoc(doc(staff(), 'availability/v-rm'), { vendorId: 'v-rm', unavailable: {}, today: 'yes', updatedAt: 5 }));
  });
});
