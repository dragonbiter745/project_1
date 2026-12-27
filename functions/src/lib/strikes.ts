import { HttpsError } from 'firebase-functions/v2/https';
import { Timestamp } from 'firebase-admin/firestore';
import { db } from '../db';

// A diner who keeps opening payments and walking away creates a Razorpay order and an unpaid order each
// time. Each one that expires unpaid is a strike against that account (never the IP: a campus shares a few
// addresses). Four are free, because a bank having a bad day looks just like this; from the fifth, new checkouts
// wait 2, 4, 8 ... minutes, at most 15. A payment that goes through wipes the record.
// Strikes start again from zero once the last one is more than 6 hours old, and the record deletes itself.

export interface Strikes {
  strikes: number;
  lastAt: number;
  until: number;
  expireAt: Timestamp;
}

const FREE = 4;
const BASE_MS = 2 * 60_000;
const MAX_MS = 15 * 60_000;
const RESET_AFTER_MS = 6 * 3_600_000;

export const strikesRef = (uid: string) => db.collection('checkoutStrikes').doc(uid);

export function cooldownMs(strikes: number): number {
  return strikes <= FREE ? 0 : Math.min(BASE_MS * 2 ** (strikes - FREE - 1), MAX_MS);
}

/** The record after one more abandoned payment. */
export function nextStrikes(prev: Strikes | undefined, now: number): Strikes {
  const strikes = prev && now - prev.lastAt <= RESET_AFTER_MS ? prev.strikes + 1 : 1;
  const wait = cooldownMs(strikes);
  return { strikes, lastAt: now, until: wait ? now + wait : 0, expireAt: Timestamp.fromMillis(now + RESET_AFTER_MS + MAX_MS) };
}

/** Refuses a new checkout while the account is cooling down. */
export async function assertNotCoolingDown(uid: string, now: number): Promise<void> {
  const s = (await strikesRef(uid).get()).data() as Strikes | undefined;
  if (!s || s.until <= now) return;
  const min = Math.ceil((s.until - now) / 60_000);
  throw new HttpsError('resource-exhausted', `You started a few payments without finishing them. Please wait ${min} minute${min === 1 ? '' : 's'} and try again.`);
}
