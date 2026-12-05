// Security fix: a refund answer only changes the attempt it is about, and a retry never runs while an
// earlier attempt may still pay (audit run-2: refunds/settle-not-bound-to-attempt). Razorpay is a local stub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db';
import { refundIdFor, sweepRefunds } from '../src/lib/refunds';
import { razorpayWebhook } from '../src/webhook/razorpayWebhook';
import { financeAction } from '../src/callable/finance';
import { call, resetDb, sign, uniqueUid, webhookCall } from './helpers';

afterEach(() => vi.unstubAllGlobals());

type Out = { status?: number; json: any };
let getRefundHandler: (id: string) => Promise<Out>;
let createHandler: (body: any) => Out;
const log: string[] = [];
const posts: any[] = [];

function stubRazorpay() {
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('http://')) return (globalThis as any).__realFetch(input, init);
    const path = url.replace('https://api.razorpay.com/v1', '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    let out: Out;
    if (/^\/payments\/[^/]+\/refund$/.test(path)) {
      posts.push({ body, key: (init?.headers as any)?.['X-Refund-Idempotency'] });
      log.push(`createRefund receipt=${body.receipt} amount=${body.amount}`);
      out = createHandler(body);
    } else if (/^\/refunds\//.test(path)) {
      const id = decodeURIComponent(path.slice('/refunds/'.length));
      log.push(`getRefund ${id}`);
      out = await getRefundHandler(id);
    } else out = { status: 500, json: { error: { description: 'unexpected' } } };
    return new Response(JSON.stringify(out.json), { status: out.status ?? 200, headers: { 'Content-Type': 'application/json' } });
  });
}

const signed = (body: unknown) => webhookCall(razorpayWebhook, body, { 'x-razorpay-signature': sign(JSON.stringify(body)), 'x-razorpay-event-id': uniqueUid('evt') });
const refundOf = async (id: string) => (await db.doc(`subOrders/${id}`).get()).data()!.refund;

describe('refund answers are bound to their attempt', () => {
  beforeEach(async () => { posts.length = 0; log.length = 0; await resetDb(); });

  async function seedTicket() {
    await db.doc('orders/o1').set({ uid: 'u1', status: 'PAID', dateKey: '2026-12-05', createdAt: Date.now(), items: [], totals: { subtotalPaise: 20000, totalPaise: 20000 }, payment: { mode: 'ONLINE', status: 'SUCCESS', rzpPaymentId: 'pay_o1' } });
    const base = { orderId: 'o1', uid: 'u1', dateKey: '2026-12-05', subtotalPaise: 10000, paymentMode: 'ONLINE', ts: { placed: Date.now() } };
    await db.doc('subOrders/o1__a').set({ ...base, vendorId: 'a', token: 'A-1', status: 'REJECTED', refund: { status: 'PENDING', amountPaise: 10000, refundId: 'rf_o1__a', gatewayRefundId: 'G0', updatedAt: Date.now() } });
  }

  it('a stale poll of attempt 0 leaves the live attempt 1 alone, and a second retry is refused while G1 is pending', async () => {
    await seedTicket();
    let releaseSweeperPoll!: (o: Out) => void;
    let sweeperPolled!: () => void;
    const polled = new Promise<void>((r) => (sweeperPolled = r));
    let first = true;
    getRefundHandler = (id) => {
      if (first && id === 'G0') {
        first = false;
        sweeperPolled();
        return new Promise<Out>((r) => (releaseSweeperPoll = r));
      }
      return Promise.resolve({ json: { id, amount: 10000, status: id === 'G0' ? 'failed' : 'pending' } });
    };
    let n = 0;
    createHandler = (body) => ({ json: { id: `G${++n}`, amount: body.amount, receipt: body.receipt, status: 'pending' } });
    stubRazorpay();

    const sweep = sweepRefunds();
    await polled;
    await signed({ event: 'refund.failed', payload: { refund: { entity: { id: 'G0', receipt: 'rf_o1__a', status: 'failed' } } } });
    expect(await refundOf('o1__a')).toMatchObject({ status: 'FAILED', gatewayRefundId: 'G0' });

    const master = uniqueUid('master');
    expect(await call(financeAction, { action: 'RETRY_REFUND', subOrderId: 'o1__a' }, master, { role: 'master' })).toMatchObject({ outcome: 'retried' });
    expect(await refundOf('o1__a')).toMatchObject({ status: 'PENDING', attempt: 1, refundId: refundIdFor('o1__a', 1), gatewayRefundId: 'G1' });

    // The stale answer about G0 arrives: it must not touch attempt 1.
    releaseSweeperPoll({ json: { id: 'G0', amount: 10000, status: 'failed' } });
    await sweep;
    expect(await refundOf('o1__a')).toMatchObject({ status: 'PENDING', attempt: 1, gatewayRefundId: 'G1' });

    // A late webhook for attempt 0 changes nothing either.
    await signed({ event: 'refund.failed', payload: { refund: { entity: { id: 'G0', receipt: 'rf_o1__a', status: 'failed' } } } });
    expect(await refundOf('o1__a')).toMatchObject({ status: 'PENDING', gatewayRefundId: 'G1' });

    // G1 finishes: PROCESSED, and only one refund was ever sent after the first.
    await signed({ event: 'refund.processed', payload: { refund: { entity: { id: 'G1', receipt: refundIdFor('o1__a', 1), status: 'processed' } } } });
    expect(await refundOf('o1__a')).toMatchObject({ status: 'PROCESSED', gatewayRefundId: 'G1' });
    expect(posts).toHaveLength(1);
  });

  it('retry asks every earlier attempt: a pending one blocks it, a failed lookup blocks it', async () => {
    await db.doc('subOrders/o1__a').set({ orderId: 'o1', uid: 'u1', vendorId: 'a', token: 'A-1', status: 'REJECTED', paymentMode: 'ONLINE', refund: { status: 'FAILED', amountPaise: 10000, refundId: refundIdFor('o1__a', 1), attempt: 1, gatewayRefundId: 'G1', pastRefundIds: ['rf_o1__a'], pastGatewayRefundIds: ['G0'], updatedAt: Date.now() } });
    await db.doc('orders/o1').set({ uid: 'u1', status: 'PAID', items: [], totals: { totalPaise: 10000 }, payment: { mode: 'ONLINE', rzpPaymentId: 'pay_o1' } });
    createHandler = (body) => ({ json: { id: 'GX', amount: body.amount, receipt: body.receipt, status: 'pending' } });
    const master = uniqueUid('master');

    getRefundHandler = (id) => Promise.resolve({ json: { id, amount: 10000, status: id === 'G0' ? 'pending' : 'failed' } });
    stubRazorpay();
    await expect(call(financeAction, { action: 'RETRY_REFUND', subOrderId: 'o1__a' }, master, { role: 'master' })).rejects.toMatchObject({ code: 'failed-precondition' });

    getRefundHandler = () => Promise.resolve({ status: 503, json: { error: { description: 'down' } } });
    await expect(call(financeAction, { action: 'RETRY_REFUND', subOrderId: 'o1__a' }, master, { role: 'master' })).rejects.toMatchObject({ code: 'unavailable' });

    getRefundHandler = (id) => Promise.resolve({ json: { id, amount: 10000, status: id === 'G0' ? 'processed' : 'failed' } });
    expect(await call(financeAction, { action: 'RETRY_REFUND', subOrderId: 'o1__a' }, master, { role: 'master' })).toMatchObject({ outcome: 'already-processed' });
    expect(await refundOf('o1__a')).toMatchObject({ status: 'PROCESSED', gatewayRefundId: 'G0' });
    expect(posts).toHaveLength(0);
  });
});
