import * as crypto from 'crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import type { CustomerRecord, UserProfile } from '@foodcourt/shared';
import { db } from '../db';
import { personOf } from './coupons';

// Diners the court manager stopped from ordering. Blocked by account, phone number and email together, so a new
// browser or a new account with the same details is still the same person. A cash order at the counter always works.

const byUid = (uid: string) => `u_${uid}`;
const byPhone = (phone: string) => `p_${crypto.createHash('sha256').update(`qrave-phone:${phone}`).digest('hex').slice(0, 40)}`;
const byPerson = (person: string) => `e_${person}`;
const ref = (id: string) => db.collection('blockedDiners').doc(id);

async function keysOf(uid: string): Promise<string[]> {
  const [user, customer] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('customers').doc(uid).get()]);
  const u = user.data() as Partial<UserProfile> | undefined;
  const c = customer.data() as Partial<CustomerRecord> | undefined;
  const email = u?.email ?? c?.email;
  const person = email ? personOf({ auth: { token: { email, email_verified: true } } } as never) : null;
  const phones = [...new Set([u?.phone, c?.phone].filter((p): p is string => Boolean(p)))];
  return [byUid(uid), ...phones.map(byPhone), ...(person ? [byPerson(person)] : [])];
}

export async function blockDiner(uid: string, reason: string, by: string, now = Date.now()): Promise<void> {
  const batch = db.batch();
  for (const k of await keysOf(uid)) batch.set(ref(k), { uid, reason, by, at: now });
  batch.set(db.collection('customers').doc(uid), { uid, blocked: { at: now, by, reason } }, { merge: true });
  await batch.commit();
}

export async function unblockDiner(uid: string): Promise<void> {
  const mine = await db.collection('blockedDiners').where('uid', '==', uid).get();
  const batch = db.batch();
  for (const d of mine.docs) batch.delete(d.ref);
  batch.set(db.collection('customers').doc(uid), { blocked: null }, { merge: true });
  await batch.commit();
}

export async function assertNotBlocked(uid: string, phone: string | null | undefined, person: string | null): Promise<void> {
  const found = await db.getAll(...[byUid(uid), ...(phone ? [byPhone(phone)] : []), ...(person ? [byPerson(person)] : [])].map(ref));
  if (found.some((d) => d.exists)) throw new HttpsError('permission-denied', 'Online ordering is switched off for you. You can still order and pay at the shop counter. If this is a mistake, talk to the food court manager.');
}
