import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { looksLikeStaff, AccountActionSchema, MAX_FAVOURITES, POLICY_VERSION, favouriteKey, type ConsentLogEntry, type UserProfile } from '@foodcourt/shared';
import { REGION, APP_CHECK_ENFORCE } from '../config';
import { app, db } from '../db';
import { customerRef, mergeCustomer } from '../lib/customers';
import { moveCouponUses, personOf, personRef } from '../lib/coupons';
import { limitLocal, limitShared, requireUid } from '../lib/guard';

/** The master console's customer list shows who a member is; guests stay anonymous there. */
async function mirrorToCustomer(uid: string, p: Partial<UserProfile>, now: number): Promise<void> {
  const ref = customerRef(uid);
  if (!(await ref.get()).exists) return;
  await ref.set(
    { member: true, name: p.name ?? null, email: p.email ?? null, photoURL: p.photoURL ?? null, ...(p.phone ? { phone: p.phone } : {}), updatedAt: now },
    { merge: true }
  );
}

const FORMER_DINER = 'Former diner';

/** Append-only proof of consent. It outlives account deletion, holding only the uid. */
function logConsent(tx: Transaction, entry: ConsentLogEntry): void {
  tx.create(db.collection('consentLog').doc(), entry);
}

/** Guests are anonymous Firebase users; an account is any other provider (Google today). */
export function signInProvider(req: Pick<CallableRequest, 'auth'>): string | null {
  const firebase = (req.auth?.token as { firebase?: { sign_in_provider?: unknown } } | undefined)?.firebase;
  return typeof firebase?.sign_in_provider === 'string' ? firebase.sign_in_provider : null;
}

/**
 * Counts as a member for member-only coupons and perks: any real account, except an email-and-password one
 * whose address has not been verified (anyone can type someone else's email, or a throwaway one, to farm
 * "new member" offers).
 */
export function isVerifiedMember(req: Pick<CallableRequest, 'auth'>): boolean {
  const provider = signInProvider(req);
  if (!provider || provider === 'anonymous') return false;
  if (provider === 'password') return (req.auth?.token as { email_verified?: unknown } | undefined)?.email_verified === true;
  return true;
}

/** Signed in with an email nobody has confirmed yet: says so, instead of "sign in" to someone who already is. */
export const emailUnconfirmed = (req: Pick<CallableRequest, 'auth'>): boolean => signInProvider(req) === 'password' && !isVerifiedMember(req);

function requireMember(req: CallableRequest): string {
  const uid = requireUid(req);
  const provider = signInProvider(req);
  if (!provider || provider === 'anonymous') throw new HttpsError('failed-precondition', 'Sign in first.');
  return uid;
}

async function updateInChunks(refs: DocumentReference[], data: Record<string, unknown>): Promise<void> {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + 400)) batch.update(ref, data);
    await batch.commit();
  }
}

/**
 * Moves a guest's sessions, orders, tickets and points into a signed-in account (PRD §7.4), for a
 * returning diner who signs in on a new phone. Safe to run twice: the second run finds nothing to move.
 */
export async function mergeGuest(from: string, to: string): Promise<{ orders: number }> {
  if (!from || from === to) return { orders: 0 };
  const [sessions, orders, tickets, ledger] = await Promise.all([
    db.collection('sessions').where('uid', '==', from).limit(200).get(),
    db.collection('orders').where('uid', '==', from).limit(500).get(),
    db.collection('subOrders').where('uid', '==', from).limit(1000).get(),
    db.collection('pointsLedger').where('uid', '==', from).limit(1000).get(),
  ]);
  await updateInChunks(sessions.docs.map((d) => d.ref), { uid: to, linkedUserId: to });
  await updateInChunks(orders.docs.map((d) => d.ref), { uid: to, mergedFrom: from });
  await updateInChunks([...tickets.docs, ...ledger.docs].map((d) => d.ref), { uid: to });

  await moveCouponUses(from, to);

  // Points, spend and visit counts move once: the guest records are marked merged (or removed) in the same transaction.
  const fromRef = db.collection('users').doc(from);
  const toRef = db.collection('users').doc(to);
  await db.runTransaction(async (tx) => {
    const [snap, guestCustomer, memberCustomer] = await Promise.all([tx.get(fromRef), tx.get(customerRef(from)), tx.get(customerRef(to))]);
    const now = Date.now();
    mergeCustomer(tx, guestCustomer, memberCustomer, now);
    const guest = snap.data() as Partial<UserProfile> | undefined;
    if (!guest || guest.mergedInto) return;
    tx.set(toRef, { pointsBalance: FieldValue.increment(guest.pointsBalance ?? 0), lifetimeSpendPaise: FieldValue.increment(guest.lifetimeSpendPaise ?? 0) }, { merge: true });
    tx.set(fromRef, { mergedInto: to, pointsBalance: 0, lifetimeSpendPaise: 0, updatedAt: now }, { merge: true });
  });
  return { orders: orders.size };
}

/** The diner's chosen name goes on the tokens of their next order at this table. */
async function renameSession(uid: string, sessionId: string | undefined, name: string | undefined): Promise<void> {
  if (!sessionId || !name) return;
  const ref = db.collection('sessions').doc(sessionId);
  const snap = await ref.get();
  if (snap.exists && snap.data()!.uid === uid && (snap.data()!.expiresAt as number) > Date.now()) await ref.update({ displayName: name });
}

/** What the account screens need straight after a change; the live users/{uid} listener follows. */
const publicProfile = (uid: string, p: Partial<UserProfile>) => ({
  uid,
  name: p.name ?? null,
  email: p.email ?? null,
  photoURL: p.photoURL ?? null,
  phone: p.phone ?? null,
  studentId: p.studentId ?? null,
  prefs: p.prefs ?? {},
  favourites: p.favourites ?? [],
  createdAt: p.createdAt ?? null,
});

export const accountAction = onCall({ region: REGION, enforceAppCheck: APP_CHECK_ENFORCE, maxInstances: 50, concurrency: 80, timeoutSeconds: 60 }, async (req) => {
  const uid = requireMember(req);
  limitLocal(`account:${uid}`, 60, 300);
  const parsed = AccountActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid request.');
  const input = parsed.data;
  const ref = db.collection('users').doc(uid);
  const now = Date.now();
  const token = req.auth!.token as { email?: string; name?: string; picture?: string };

  if (input.action === 'SYNC') {
    // No account without consent to the current Terms and Privacy Policy (DPDP s.6).
    // Checked before anything moves, so a refused sign-in changes nothing.
    const accept = input.accept;
    if (accept && accept.version !== POLICY_VERSION) throw new HttpsError('failed-precondition', 'Our Terms have changed. Reload the page and agree to the latest version.');
    if (!accept && ((await ref.get()).data() as Partial<UserProfile> | undefined)?.consent?.terms?.version !== POLICY_VERSION) {
      throw new HttpsError('failed-precondition', 'Agree to the Terms and Privacy Policy to continue.');
    }
    let merged = 0;
    if (input.guestToken) {
      try {
        const guest = await getAuth(app).verifyIdToken(input.guestToken);
        if (guest.firebase?.sign_in_provider === 'anonymous' && guest.uid !== uid) merged = (await mergeGuest(guest.uid, uid)).orders;
      } catch (err) {
        // An expired or forged guest token only means nothing is merged; sign-in itself still works.
        logger.warn('Guest merge skipped', { uid, err: (err as Error).message });
      }
    }
    const { profile, firstSignIn } = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const existing = (snap.data() ?? {}) as Partial<UserProfile>;
      // Recorded once per policy version, so signing in again doesn't grow the log.
      const recordTerms = accept !== undefined && existing.consent?.terms?.version !== accept.version;
      if (recordTerms) logConsent(tx, { uid, purpose: 'terms', granted: true, version: accept.version, at: now, source: signInProvider(req) ?? 'unknown' });
      const next: Partial<UserProfile> = {
        member: true,
        email: token.email ?? existing.email ?? null,
        photoURL: token.picture ?? existing.photoURL ?? null,
        lastLoginAt: now,
        updatedAt: now,
        ...(existing.name ? {} : token.name?.trim() && !looksLikeStaff(token.name) ? { name: token.name.trim().slice(0, 40) } : {}),
        ...(existing.createdAt ? {} : { createdAt: now }),
        ...(existing.prefs ? {} : { prefs: { orderUpdates: true } }),
        ...(existing.pointsBalance === undefined ? { pointsBalance: 0 } : {}),
        ...(existing.lifetimeSpendPaise === undefined ? { lifetimeSpendPaise: 0 } : {}),
        ...(recordTerms ? { consent: { ...existing.consent, terms: { version: accept.version, at: now } } } : {}),
      };
      tx.set(ref, next, { merge: true });
      return { profile: { ...existing, ...next }, firstSignIn: !existing.member };
    });
    await Promise.all([renameSession(uid, input.sessionId, profile.name), mirrorToCustomer(uid, profile, now)]);
    return { profile: publicProfile(uid, profile), merged, firstSignIn };
  }

  if (input.action === 'UPDATE_PROFILE') {
    if (input.name !== undefined && looksLikeStaff(input.name)) throw new HttpsError('invalid-argument', 'Use your own name. Words like "staff" or "manager" would confuse the counter.');
    const changes: Record<string, unknown> = { updatedAt: now };
    if (input.name !== undefined) changes.name = input.name;
    if (input.phone !== undefined) changes.phone = input.phone || FieldValue.delete();
    if (input.studentId !== undefined) changes.studentId = input.studentId.toUpperCase() || FieldValue.delete();
    await ref.set(changes, { merge: true });
    const saved = ((await ref.get()).data() ?? {}) as Partial<UserProfile>;
    await Promise.all([renameSession(uid, input.sessionId, input.name), mirrorToCustomer(uid, saved, now)]);
    return { profile: publicProfile(uid, saved) };
  }

  if (input.action === 'SET_PREFS') {
    const prefs = Object.fromEntries(Object.entries({ vegOnly: input.vegOnly, offers: input.offers, orderUpdates: input.orderUpdates }).filter(([, v]) => v !== undefined));
    await db.runTransaction(async (tx) => {
      const before = ((await tx.get(ref)).data() as Partial<UserProfile> | undefined)?.prefs?.offers === true;
      // Offers are marketing: a separate consent, logged every time it is given or withdrawn.
      const offersChanged = input.offers !== undefined && input.offers !== before;
      if (offersChanged) logConsent(tx, { uid, purpose: 'offers', granted: input.offers!, version: POLICY_VERSION, at: now, source: 'settings' });
      tx.set(ref, { prefs, updatedAt: now, ...(offersChanged ? { consent: { offers: { granted: input.offers!, version: POLICY_VERSION, at: now } } } : {}) }, { merge: true });
    });
    return { prefs };
  }

  if (input.action === 'FAVOURITE') {
    const key = favouriteKey(input.vendorId, input.itemId);
    const favourites = await db.runTransaction(async (tx) => {
      const list = (((await tx.get(ref)).data() as Partial<UserProfile> | undefined)?.favourites ?? []).filter((k) => k !== key);
      if (input.on) {
        if (list.length >= MAX_FAVOURITES) throw new HttpsError('resource-exhausted', `You can save up to ${MAX_FAVOURITES} dishes. Remove one first.`);
        list.unshift(key);
      }
      tx.set(ref, { favourites: list, updatedAt: now }, { merge: true });
      return list;
    });
    return { favourites };
  }

  if (input.action === 'MY_DATA') {
    await limitShared(`my-data:${uid}`, 5, 3600);
    const own = (name: string, n: number) => db.collection(name).where('uid', '==', uid).limit(n).get();
    const [profile, summary, orders, tickets, visits, inbox, sessions, complaints, coupons, points, consent, phones] = await Promise.all([
      ref.get(), customerRef(uid).get(), own('orders', 1000), own('subOrders', 2000), own('visits', 1000), own('inbox', 500), own('sessions', 200), own('issues', 200), own('couponUses', 200), own('pointsLedger', 1000), own('consentLog', 200), own('pushTokens', 50),
    ]);
    const rows = (s: FirebaseFirestore.QuerySnapshot) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as Record<string, unknown>);
    // Left out: what each shop pays Qrave (the shops' own terms) and the secret half of a phone's alert address.
    const without = (r: Record<string, unknown>[], keys: string[]) => r.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k))));
    return {
      exportedAt: new Date(now).toISOString(),
      account: profile.data() ?? null,
      summary: summary.data() ?? null,
      orders: without(rows(orders), ['commissionTerms', 'checkoutKey']),
      tickets: without(rows(tickets), ['commissionPaise', 'shopRefundPaise', 'updatedBy']),
      visits: rows(visits),
      messages: rows(inbox),
      sessions: rows(sessions),
      complaints: rows(complaints),
      couponsUsed: rows(coupons),
      points: rows(points),
      consent: rows(consent),
      phonesWithAlerts: phones.docs.map((d) => ({ addedAt: d.data().createdAt ?? null })),
    };
  }

  // DELETE_ACCOUNT: orders and tickets stay for the court's accounts, without the diner's name or number.
  const [orders, tickets] = await Promise.all([
    db.collection('orders').where('uid', '==', uid).limit(1000).get(),
    db.collection('subOrders').where('uid', '==', uid).limit(2000).get(),
  ]);
  // Food still being made needs a name to call; deleting now would leave the kitchen with nobody.
  const cooking = tickets.docs.find((d) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(d.data().status as string));
  if (cooking) throw new HttpsError('failed-precondition', `You still have food on the way (token ${String(cooking.data().token)}). Collect it first, then delete your account.`);
  // What they wrote in complaints goes too; the reason and the token stay for the shop's records.
  const complaints = await db.collection('issues').where('uid', '==', uid).limit(500).get();
  await updateInChunks(complaints.docs.map((d) => d.ref), { text: null, entries: FieldValue.delete(), customerName: null });
  await updateInChunks(orders.docs.map((d) => d.ref), { customerPhone: FieldValue.delete(), displayName: FORMER_DINER, complaints: FieldValue.delete(), accountDeletedAt: now });
  await updateInChunks(tickets.docs.map((d) => d.ref), { customerDisplay: FORMER_DINER });
  // Everything kept only for them goes: sessions with their name, visits, messages, phones, coupon records.
  for (const name of ['sessions', 'visits', 'inbox', 'pushTokens', 'couponUses', 'couponHolds', 'checkoutLocks']) {
    for (;;) {
      const mine = await db.collection(name).where('uid', '==', uid).limit(400).get();
      if (mine.empty) break;
      const batch = db.batch();
      for (const d of mine.docs) batch.delete(d.ref);
      await batch.commit();
      if (mine.size < 400) break;
    }
  }
  // A one-way code of the email and a count remain, so a "first order" offer cannot be taken again and again.
  const person = personOf(req);
  const placed = ((await customerRef(uid).get()).data() as { orders?: number; failedOrders?: number } | undefined) ?? {};
  if (person && (placed.orders ?? 0) - (placed.failedOrders ?? 0) > 0) await personRef(person).set({ orders: (placed.orders ?? 0) - (placed.failedOrders ?? 0), updatedAt: now }, { merge: true });
  await Promise.all([ref.delete(), customerRef(uid).delete(), db.collection('checkoutStrikes').doc(uid).delete()]);
  await db.collection('auditLogs').add({ at: now, by: uid, area: 'account', action: 'DELETE_ACCOUNT', orders: orders.size });
  try {
    await getAuth(app).deleteUser(uid);
  } catch (err) {
    logger.error('Auth user delete failed', { uid, err: (err as Error).message });
  }
  return { deleted: true };
});
