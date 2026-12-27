import { deleteField, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { ComplaintActionInput, VendorActionName } from '@foodcourt/shared';
import { getDb } from './db';
import { getFunctionsClient, httpsCallable } from './functions';

// Real kitchen and court actions. Status changes go through the vendorAction callable (the shared
// status machine runs server-side); stock, pause and flags are rule-checked document writes.

export class ActionError extends Error {}

function message(err: unknown): string {
  const e = err as { code?: string; message?: string };
  if (e?.code === 'functions/unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine)) return 'No connection. Check the network and try again.';
  return e?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Try again.';
}

async function vendorAction(subOrderId: string, action: VendorActionName, reason?: string): Promise<boolean> {
  try {
    await httpsCallable(getFunctionsClient(), 'vendorAction')({ subOrderId, action, ...(reason ? { reason } : {}) });
    return true;
  } catch (err) {
    throw new ActionError(message(err));
  }
}

async function complaintAction(data: ComplaintActionInput): Promise<boolean> {
  try {
    await httpsCallable(getFunctionsClient(), 'complaintAction')(data);
    return true;
  } catch (err) {
    throw new ActionError(message(err));
  }
}

/** Answers a complaint; the customer sees the reply on their order. */
export const replyToComplaint = (issueId: string, reply: string) => complaintAction({ action: 'REPLY', issueId, reply });
/** Gives the customer everything they paid for this ticket back; the shop pays. */
export const refundOrder = (subOrderId: string, reply: string) => complaintAction({ action: 'REFUND', subOrderId, reply });

export const acceptOrder = (id: string) => vendorAction(id, 'ACCEPT');
export const markReady = (id: string) => vendorAction(id, 'READY');
export const undoReady = (id: string) => vendorAction(id, 'UNDO_READY');
export const markCollected = (id: string) => vendorAction(id, 'COLLECTED');
export const rejectOrder = (id: string, reason: string) => vendorAction(id, 'REJECT', reason);
export const cancelSubOrder = (id: string, reason: string) => vendorAction(id, 'CANCEL', reason);

async function write(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    throw new ActionError(message(err));
  }
}

/** Writes only this dish, so two devices marking stock at once never undo each other. */
export function setItemAvailable(vendorId: string, itemId: string, available: boolean): Promise<void> {
  return write(() => setDoc(doc(getDb(), 'availability', vendorId), { vendorId, unavailable: { [itemId]: available ? deleteField() : true }, updatedAt: Date.now() }, { merge: true }));
}

export const pauseOrders = (vendorId: string, until: number | null) =>
  write(() => updateDoc(doc(getDb(), 'vendors', vendorId), { acceptingOrders: false, pausedUntil: until ? new Date(until).toISOString() : null, updatedAt: Date.now() }));

export const resumeOrders = (vendorId: string) =>
  write(() => updateDoc(doc(getDb(), 'vendors', vendorId), { acceptingOrders: true, pausedUntil: null, updatedAt: Date.now() }));

/** The court manager closes a shop until the manager reopens it: the rules refuse a kitchen or shop login that tries. */
export const closeByManager = (vendorId: string) =>
  write(() => updateDoc(doc(getDb(), 'vendors', vendorId), { acceptingOrders: false, pausedUntil: null, managerHold: true, updatedAt: Date.now() }));

export const reopenByManager = (vendorId: string) =>
  write(() => updateDoc(doc(getDb(), 'vendors', vendorId), { acceptingOrders: true, pausedUntil: null, managerHold: false, updatedAt: Date.now() }));

/**
 * "This kitchen's screen is open and online." Written once a minute while the board runs; checkout refuses
 * a shop whose screen has been silent for a few minutes, so nobody pays for food no one can see.
 */
export const sendHeartbeat = (vendorId: string) => setDoc(doc(getDb(), 'presence', vendorId), { vendorId, at: serverTimestamp() });

export const setPrepMinutes = (vendorId: string, minutes: number) =>
  write(() => updateDoc(doc(getDb(), 'vendors', vendorId), { defaultPrepMin: Math.min(60, Math.max(3, Math.round(minutes))), updatedAt: Date.now() }));

export const setPaymentsEnabled = (enabled: boolean) => write(() => updateDoc(doc(getDb(), 'config', 'global'), { 'flags.paymentsEnabled': enabled }));
export const setMaintenance = (on: boolean) => write(() => updateDoc(doc(getDb(), 'config', 'global'), { 'flags.maintenance': on }));
export const setKitchenScreenRequired = (on: boolean) => write(() => updateDoc(doc(getDb(), 'config', 'global'), { 'flags.kitchenScreenRequired': on }));

export interface CreateCounterOrderInput {
  vendorId: string;
  items: Array<{
    itemId: string;
    vendorId: string;
    name: string;
    pricePaise: number;
    veg: boolean;
    qty: number;
    note?: string;
  }>;
  paymentMethod: 'cash' | 'upi_direct';
  /** One key per sale: a retry after a lost answer gets the same order back instead of a second one. */
  checkoutKey: string;
  customerName?: string;
  customerPhone?: string;
}

export async function createCounterOrder(input: CreateCounterOrderInput): Promise<{ orderId: string }> {
  try {
    const fn = httpsCallable<unknown, { orderId: string }>(getFunctionsClient(), 'createCheckout');
    const now = Date.now();
    const name = input.customerName?.trim();
    const phone = input.customerPhone?.trim();
    const res = await fn({
      sessionId: `counter_${input.vendorId}_${now}`,
      checkoutKey: input.checkoutKey,
      items: input.items,
      source: 'counter',
      paymentMethod: input.paymentMethod,
      ...(name ? { customerName: name } : {}),
      ...(phone ? { customerPhone: phone } : {}),
    });
    return res.data;
  } catch (err) {
    throw new ActionError(message(err));
  }
}
