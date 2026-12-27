import * as crypto from 'crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import type { StaffMember } from '@foodcourt/shared';
import { db } from '../db';

/**
 * Staff PINs, per shop, in staffPins/{vendorId} (server only: the rules let no client read it). A PIN says WHO on a
 * shared kitchen login gave money back. It is not a sign-in: the caller already has the shop's login.
 */
interface StoredMember extends StaffMember {
  salt: string;
  hash: string;
}
interface PinDoc {
  members: StoredMember[];
  fails?: number;
  failsResetAt?: number;
}

const MAX_FAILS = 8;
const FAIL_WINDOW_MS = 15 * 60_000;
export const MAX_STAFF = 20;

const ref = (vendorId: string) => db.collection('staffPins').doc(vendorId);
const hashPin = (pin: string, salt: string) => crypto.scryptSync(pin, salt, 32).toString('hex');
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const matching = (members: StoredMember[], pin: string) => members.find((m) => same(hashPin(pin, m.salt), m.hash));
const publicOf = ({ id, name, canApprove }: StoredMember): StaffMember => ({ id, name, canApprove });

export async function listStaff(vendorId: string): Promise<StaffMember[]> {
  return (((await ref(vendorId).get()).data() as PinDoc | undefined)?.members ?? []).map(publicOf);
}

/** Adds a person, or changes one. Without a new PIN the old one stays. */
export async function saveStaff(vendorId: string, input: { id: string; name: string; canApprove: boolean; pin?: string }): Promise<StaffMember[]> {
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(ref(vendorId))).data() as PinDoc | undefined;
    const members = [...(data?.members ?? [])];
    const at = members.findIndex((m) => m.id === input.id);
    if (at < 0 && !input.pin) throw new HttpsError('invalid-argument', 'Choose a PIN of 4 to 6 digits.');
    if (at < 0 && members.length >= MAX_STAFF) throw new HttpsError('failed-precondition', `A shop can have ${MAX_STAFF} people.`);
    if (input.pin) {
      const taken = matching(members, input.pin);
      if (taken && taken.id !== input.id) throw new HttpsError('failed-precondition', 'Choose a different PIN.');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const secret = input.pin ? { salt, hash: hashPin(input.pin, salt) } : { salt: members[at]!.salt, hash: members[at]!.hash };
    const next: StoredMember = { id: input.id, name: input.name, canApprove: input.canApprove, ...secret };
    if (at < 0) members.push(next);
    else members[at] = next;
    if (!members.some((m) => m.canApprove)) throw new HttpsError('failed-precondition', 'At least one person must be able to approve cash given back.');
    tx.set(ref(vendorId), { members, fails: 0 });
    tx.update(db.collection('vendors').doc(vendorId), { staffPins: true, updatedAt: Date.now() });
    return members.map(publicOf);
  });
}

export async function removeStaff(vendorId: string, id: string): Promise<StaffMember[]> {
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(ref(vendorId))).data() as PinDoc | undefined;
    const members = (data?.members ?? []).filter((m) => m.id !== id);
    if (members.length > 0 && !members.some((m) => m.canApprove)) throw new HttpsError('failed-precondition', 'Let someone else approve first: at least one person must be able to.');
    tx.set(ref(vendorId), { members, fails: 0 });
    tx.update(db.collection('vendors').doc(vendorId), { staffPins: members.length > 0, updatedAt: Date.now() });
    return members.map(publicOf);
  });
}

/**
 * Who is giving money back. Returns null when the shop has no PINs. `approver`: cash leaves the drawer, so the PIN
 * must belong to someone the owner lets approve. Eight wrong PINs lock the shop's PINs for 15 minutes.
 */
export async function whoIs(vendorId: string, pin: string | undefined, approver: boolean): Promise<StaffMember | null> {
  const data = (await ref(vendorId).get()).data() as PinDoc | undefined;
  if (!data?.members?.length) return null;
  if (!pin) throw new HttpsError('failed-precondition', 'Enter your staff PIN.');
  const now = Date.now();
  if ((data.fails ?? 0) >= MAX_FAILS && now < (data.failsResetAt ?? 0)) throw new HttpsError('resource-exhausted', 'Too many wrong PINs. Wait 15 minutes, or ask the owner to do it.');
  const found = matching(data.members, pin);
  if (!found) {
    await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref(vendorId))).data() as PinDoc | undefined;
      const fresh = !d?.failsResetAt || now >= d.failsResetAt;
      tx.update(ref(vendorId), { fails: fresh ? 1 : (d!.fails ?? 0) + 1, failsResetAt: fresh ? now + FAIL_WINDOW_MS : d!.failsResetAt });
    });
    throw new HttpsError('permission-denied', 'That PIN is not right.');
  }
  if (approver && !found.canApprove) throw new HttpsError('permission-denied', `${found.name} can't approve giving cash back. Ask the owner or a manager of the shop.`);
  if (data.fails) await ref(vendorId).update({ fails: 0 });
  return publicOf(found);
}
