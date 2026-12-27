import crypto from 'node:crypto';
import type { IssueReason, OrderComplaint } from '@foodcourt/shared';
import { db } from '../db';

// Problems diners report on their own orders. The manager reads them from `issues`; the diner cannot read that
// collection, so what they may see (number, status, reply) is copied onto their order by the server.

/** One complaint per ticket: reporting again adds to it instead of opening a second one. */
const complaintId = (orderId: string, subOrderId: string | null) => `complaint_${subOrderId ?? orderId}`;
const complaintKey = (subOrderId: string | null) => subOrderId ?? 'order';

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
/** Short enough to read out at a counter; the same ticket always gets the same number. */
export function complaintNumber(id: string): string {
  const hash = crypto.createHash('sha256').update(id).digest();
  return `C-${Array.from(hash.subarray(0, 6), (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
}

export interface ComplaintInput {
  orderId: string;
  subOrderId: string | null;
  vendorId: string | null;
  vendorName: string | null;
  token: string | null;
  /** What staff need to find the order and judge the complaint. */
  pickupCode: string | null;
  customerName: string | null;
  dishes: string | null;
  reason: IssueReason;
  text: string | null;
  uid: string;
}

/** How often this diner complained and was refunded lately, for whoever judges the next one. Never shown to the diner. */
async function complaintHistory(uid: string, thisId: string, now: number): Promise<{ priorComplaints: number; priorRefunds: number }> {
  const since = now - 90 * 86_400_000;
  const [issues, tickets] = await Promise.all([db.collection('issues').where('uid', '==', uid).limit(100).get(), db.collection('subOrders').where('uid', '==', uid).where('refund.paidBy', '==', 'shop').limit(100).get()]);
  return {
    priorComplaints: issues.docs.filter((d) => d.id !== thisId && d.id.startsWith('complaint_') && ((d.data().createdAt as number) ?? 0) > since).length,
    priorRefunds: tickets.docs.filter((d) => ((d.data().ts?.placed as number) ?? 0) > since).length,
  };
}

/** Opens the complaint, or adds to the open one. An answered complaint opens again with its history kept. */
export async function fileComplaint(input: ComplaintInput, now = Date.now()): Promise<{ issueId: string; number: string }> {
  const id = complaintId(input.orderId, input.subOrderId);
  const number = complaintNumber(id);
  const ref = db.collection('issues').doc(id);
  const orderRef = db.collection('orders').doc(input.orderId);
  const history = await complaintHistory(input.uid, id, now).catch(() => null);
  await db.runTransaction(async (tx) => {
    const prior = (await tx.get(ref)).data() as { entries?: unknown[] } | undefined;
    const entry = { from: 'diner', reason: input.reason, text: input.text, at: now };
    tx.set(
      ref,
      { ...input, ...(history ?? {}), number, status: 'open', createdAt: now, entries: [...(prior?.entries ?? []), entry].slice(-20) },
      { merge: true }
    );
    const shown: OrderComplaint = { number, status: 'open', reply: null, at: now, repliedAt: null };
    tx.update(orderRef, { [`complaints.${complaintKey(input.subOrderId)}`]: shown });
  });
  return { issueId: id, number };
}

/** The answer from the shop or the manager: kept on the complaint, shown on the diner's order, and the complaint is closed. */
export async function answerComplaint(issueId: string, reply: string, by: string, from: 'shop' | 'manager', now = Date.now()): Promise<'answered' | 'missing'> {
  const ref = db.collection('issues').doc(issueId);
  return db.runTransaction(async (tx) => {
    const issue = (await tx.get(ref)).data() as (ComplaintInput & { number?: string; createdAt: number; entries?: unknown[] }) | undefined;
    // Only diners' complaints have a uid; money issues are closed with RESOLVE_ISSUE.
    if (!issue?.uid || !issue.orderId) return 'missing';
    const orderRef = db.collection('orders').doc(issue.orderId);
    const order = await tx.get(orderRef);
    tx.update(ref, {
      status: 'resolved',
      resolvedAt: now,
      resolvedBy: by,
      resolution: reply,
      entries: [...(issue.entries ?? []), { from, text: reply, by, at: now }].slice(-20),
    });
    if (order.exists) {
      const shown: OrderComplaint = { number: issue.number ?? complaintNumber(issueId), status: 'answered', reply, at: issue.createdAt, repliedAt: now };
      tx.update(orderRef, { [`complaints.${complaintKey(issue.subOrderId)}`]: shown });
    }
    return 'answered';
  });
}

/** Answers whatever the diner reported about this ticket, if anything. */
export async function answerTicketComplaint(orderId: string, subOrderId: string, reply: string, by: string, from: 'shop' | 'manager', now = Date.now()): Promise<'answered' | 'missing'> {
  return answerComplaint(complaintId(orderId, subOrderId), reply, by, from, now);
}
