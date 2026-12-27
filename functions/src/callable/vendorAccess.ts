import * as crypto from 'crypto';
import { getAuth, type Auth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  INVITE_TTL_HOURS,
  InviteCompleteSchema,
  InviteLookupSchema,
  VENDOR_LOGIN_ROLES,
  VendorAccessActionSchema,
  type InviteInfo,
  type MasterLevel,
  type VendorAccessList,
  type VendorLoginRole,
  type VendorLoginRow,
} from '@foodcourt/shared';
import { BRAND_URL, REGION, RESEND_API_KEY, SHOP_ADMIN_URL, VENDOR_URL, APP_CHECK_ENFORCE } from '../config';
import { app, db } from '../db';
import { RUNNERS, clientIp, limitLocal, limitShared, requireLevel, requireSecondFactor } from '../lib/guard';
import { inviteEmail } from '../lib/inviteEmail';
import { sendMail } from '../lib/mailer';
import { balanceOwed } from './finance';

type AuthApi = Pick<Auth, 'getUserByEmail' | 'getUser' | 'createUser' | 'updateUser' | 'setCustomUserClaims' | 'deleteUser' | 'listUsers' | 'revokeRefreshTokens'>;
let authClient: () => AuthApi = () => getAuth(app);
/** Test hook: swap the Admin Auth client for an in-memory one. */
export const setAccessAuthClient = (fn: () => AuthApi): void => {
  authClient = fn;
};

/** The same Auth client (or test stand-in) for the court's own logins. */
export const accessAuth = () => authClient();

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const isRole = (r: unknown): r is VendorLoginRole => VENDOR_LOGIN_ROLES.includes(r as VendorLoginRole);
/** Seeded stand-in logins (kitchen-rm@foodcourt.local) are not real inboxes. */
const isPlaceholder = (email: string) => /\.(local|test|invalid|example)$/i.test(email.split('@')[1] ?? '');

interface Claims {
  role?: string;
  vendorId?: string;
}
const claimsOf = (u: UserRecord): Claims => (u.customClaims ?? {}) as Claims;

const accessRef = (uid: string) => db.doc(`vendorAccess/${uid}`);
/** Legal and bank details: the court and the shop's own owner login may read them, kitchens and diners never. */
const shopPrivateRef = (vendorId: string) => db.doc(`shopPrivate/${vendorId}`);
const inviteRef = (hash: string) => db.doc(`invites/${hash}`);

/** Which app the link opens: kitchen logins use the kitchen display, finance logins use shop admin. */
const appFor = (role: InviteInfo['role']): InviteInfo['app'] => (role === 'master' ? 'console' : role === 'vendorFinance' ? 'shop-admin' : 'kitchen');
const baseUrl = (role: VendorLoginRole) => (appFor(role) === 'shop-admin' ? SHOP_ADMIN_URL.value() : VENDOR_URL.value()).replace(/\/+$/, '');

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

/**
 * Every Auth account, a page at a time, within a time budget. Diners' guest accounts are in the same list, so
 * there is no fixed cap: `complete` says whether the whole list was read.
 */
export async function allUsers(auth: AuthApi, budgetMs = 40_000): Promise<{ users: UserRecord[]; complete: boolean }> {
  const users: UserRecord[] = [];
  const started = Date.now();
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    users.push(...page.users.filter((u) => Boolean(u.email))); // guest accounts have no email and are never shop logins
    pageToken = page.pageToken;
  } while (pageToken && Date.now() - started < budgetMs);
  return { users, complete: !pageToken };
}

/** Shop logins known from their access records (every invited login has one), whatever the Auth list says. */
async function recordedLogins(auth: AuthApi, vendorId?: string): Promise<UserRecord[]> {
  const q = vendorId ? db.collection('vendorAccess').where('vendorId', '==', vendorId) : db.collection('vendorAccess');
  const snap = await q.limit(2000).get();
  const users: UserRecord[] = [];
  for (let i = 0; i < snap.docs.length; i += 20) {
    const found = await Promise.all(snap.docs.slice(i, i + 20).map((d) => auth.getUser(d.id).catch(() => null)));
    users.push(...found.filter((u): u is UserRecord => Boolean(u)));
  }
  return users;
}

const byUid = (lists: UserRecord[][]) => [...new Map(lists.flat().map((u) => [u.uid, u])).values()];

export const vendorAccess = onCall({ region: REGION, maxInstances: 5, timeoutSeconds: 120, secrets: [RESEND_API_KEY] }, async (req) => {
  const by = requireLevel(req, RUNNERS);
  requireSecondFactor(req);
  await limitShared(`vendor-access:${by}`, 120, 300);
  const parsed = VendorAccessActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid request.');
  const input = parsed.data;
  const auth = authClient();
  // The log is read by people, so it names the person and not their account id.
  const who = typeof req.auth?.token.email === 'string' ? req.auth.token.email : by;
  const audit = (details: Record<string, unknown>) => db.collection('auditLogs').add({ at: Date.now(), by: who, area: 'vendor-access', ...details });

  /** Writes a fresh single-use link (replacing any older one) and emails it. */
  const sendLink = async (user: UserRecord, vendorId: string, role: VendorLoginRole, kind: 'invite' | 'reset') => {
    const access = await accessRef(user.uid).get();
    // The link goes to the address the court issued, never to one the account holder switched it to. A login
    // whose email was changed away is put back on its issued address first.
    const issued = typeof access.data()?.email === 'string' ? (access.data()!.email as string) : user.email!;
    const email = issued;
    await limitShared(`invite-email:${email}`, 5, 3600);
    if (user.email?.toLowerCase() !== issued.toLowerCase()) {
      try {
        await auth.updateUser(user.uid, { email: issued, emailVerified: false });
      } catch (err) {
        if ((err as { code?: string }).code === 'auth/email-already-exists') {
          throw new HttpsError('failed-precondition', `This login's address was changed, and ${issued} now belongs to another account. Remove this login and invite the shop again.`);
        }
        throw err;
      }
      // Whoever moved the login to their own inbox is signed out with it.
      await auth.revokeRefreshTokens(user.uid);
      await audit({ action: 'RESTORE_ISSUED_EMAIL', vendorId, email: issued, was: user.email ?? null });
    }
    const shop = await db.doc(`vendors/${vendorId}`).get();
    if (!shop.exists) throw new HttpsError('not-found', 'No such shop.');
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = sha256(token);
    const now = Date.now();
    const old = access.data()?.inviteHash as string | undefined;
    const batch = db.batch();
    if (old) batch.delete(inviteRef(old));
    batch.set(inviteRef(hash), { uid: user.uid, email, vendorId, role, kind, createdAt: now, expiresAt: now + INVITE_TTL_HOURS * 3600_000, by });
    batch.set(accessRef(user.uid), { uid: user.uid, email, vendorId, role, inviteHash: hash, ...(access.exists ? {} : { invitedAt: now, invitedBy: by }) }, { merge: true });
    await batch.commit();
    const link = `${baseUrl(role)}/set-password?t=${token}`;
    await sendMail(inviteEmail({ to: email, shopName: String(shop.data()?.name ?? 'your shop'), role, link, kind, logoUrl: `${BRAND_URL.value().replace(/\/+$/, '')}/qrave-wordmark.png` }));
    await accessRef(user.uid).set({ lastSentAt: Date.now(), sendCount: FieldValue.increment(1) }, { merge: true });
    await audit({ action: kind === 'reset' ? 'SEND_RESET' : 'SEND_INVITE', vendorId, email, role });
  };

  const vendorUser = async (uid: string): Promise<{ user: UserRecord; claims: Claims & { role: VendorLoginRole; vendorId: string } }> => {
    const user = await auth.getUser(uid).catch(() => null);
    const claims = user ? claimsOf(user) : {};
    if (!user || !isRole(claims.role) || !claims.vendorId) throw new HttpsError('not-found', 'No such shop login.');
    return { user, claims: claims as Claims & { role: VendorLoginRole; vendorId: string } };
  };

  switch (input.action) {
    case 'LIST': {
      // The screen must open quickly: a short look at the Auth list, plus every login that has an access record.
      const listed = await allUsers(auth, 10_000);
      const staff = byUid([listed.users, await recordedLogins(auth)]).filter((u) => u.email && isRole(claimsOf(u).role) && claimsOf(u).vendorId);
      const access = new Map<string, FirebaseFirestore.DocumentData>();
      if (staff.length) for (const d of await db.getAll(...staff.map((u) => accessRef(u.uid)))) if (d.exists) access.set(d.id, d.data()!);
      // Logins made before access records existed get their address recorded now, so it is pinned from here on.
      const unpinned = staff.filter((u) => typeof access.get(u.uid)?.email !== 'string');
      if (unpinned.length) {
        const pin = db.batch();
        for (const u of unpinned.slice(0, 400)) pin.set(accessRef(u.uid), { uid: u.uid, email: u.email, vendorId: claimsOf(u).vendorId, role: claimsOf(u).role, ...(access.has(u.uid) ? {} : { activatedAt: Date.now(), legacy: true }) }, { merge: true });
        await pin.commit();
      }
      const logins: VendorLoginRow[] = staff.map((u) => {
        const a = access.get(u.uid);
        const claims = claimsOf(u);
        const signedIn = u.metadata.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) : undefined;
        // No access record means a login created before invites existed: it already has a password. A sign-in time
        // alone proves nothing: Firebase reports one for a brand-new account too.
        const activated = !a || Boolean(a.activatedAt);
        return {
          uid: u.uid,
          email: u.email!,
          vendorId: claims.vendorId!,
          role: claims.role as VendorLoginRole,
          status: u.disabled ? 'disabled' : activated ? 'active' : 'invited',
          placeholder: isPlaceholder(u.email!),
          ...(typeof a?.lastSentAt === 'number' ? { lastSentAt: a.lastSentAt } : {}),
          ...(typeof a?.activatedAt === 'number' ? { activatedAt: a.activatedAt } : {}),
          ...(signedIn && activated ? { lastSignInAt: signedIn } : {}),
        };
      });
      return { logins } satisfies VendorAccessList;
    }

    case 'INVITE': {
      if (!(await db.doc(`vendors/${input.vendorId}`).get()).exists) throw new HttpsError('not-found', 'Pick a shop from the list.');
      let user = await auth.getUserByEmail(input.email).catch(() => null);
      if (user) {
        const c = claimsOf(user);
        if (c.role === 'master') throw new HttpsError('failed-precondition', 'That email belongs to the court manager.');
        if (!isRole(c.role) || !c.vendorId) throw new HttpsError('failed-precondition', 'That email already has a Qrave account. Use a different email for the shop login.');
        if (c.vendorId !== input.vendorId) throw new HttpsError('failed-precondition', 'That email already belongs to another shop.');
        if (user.disabled) throw new HttpsError('failed-precondition', 'That login is switched off. Switch it on first.');
        if (c.role !== input.role) await auth.setCustomUserClaims(user.uid, { role: input.role, vendorId: input.vendorId });
      } else {
        // The account starts with a random password nobody ever sees; the person sets their own through the link.
        user = await auth.createUser({ email: input.email, password: crypto.randomBytes(24).toString('base64url'), emailVerified: false });
        await auth.setCustomUserClaims(user.uid, { role: input.role, vendorId: input.vendorId });
      }
      const a = (await accessRef(user.uid).get()).data();
      await sendLink(user, input.vendorId, input.role, a?.activatedAt ? 'reset' : 'invite');
      return { uid: user.uid };
    }

    case 'RESEND': {
      const { user, claims } = await vendorUser(input.uid);
      const issuedEmail = ((await accessRef(user.uid).get()).data()?.email as string | undefined) ?? user.email!;
      if (isPlaceholder(issuedEmail)) throw new HttpsError('failed-precondition', 'That is a stand-in address, not a real inbox. Invite the shop’s real email instead.');
      if (user.disabled) throw new HttpsError('failed-precondition', 'That login is switched off. Switch it on first.');
      const a = (await accessRef(user.uid).get()).data();
      const activated = !a || Boolean(a.activatedAt);
      await sendLink(user, claims.vendorId, claims.role, activated ? 'reset' : 'invite');
      return { ok: true };
    }

    case 'SET_ENABLED': {
      const { user, claims } = await vendorUser(input.uid);
      await auth.updateUser(user.uid, { disabled: !input.enabled });
      if (!input.enabled) await auth.revokeRefreshTokens(user.uid);
      await audit({ action: input.enabled ? 'ENABLE_LOGIN' : 'DISABLE_LOGIN', vendorId: claims.vendorId, email: user.email });
      return { ok: true };
    }

    case 'REMOVE_LOGIN': {
      const { user, claims } = await vendorUser(input.uid);
      const a = (await accessRef(user.uid).get()).data();
      await auth.deleteUser(user.uid);
      const batch = db.batch();
      batch.delete(accessRef(user.uid));
      if (a?.inviteHash) batch.delete(inviteRef(a.inviteHash as string));
      await batch.commit();
      await audit({ action: 'REMOVE_LOGIN', vendorId: claims.vendorId, email: user.email });
      return { ok: true };
    }

    case 'CREATE_SHOP': {
      if (input.open === input.close) throw new HttpsError('invalid-argument', 'Opening and closing time cannot be the same.');
      const id = `vendor-${slug(input.name)}`;
      if (id === 'vendor-') throw new HttpsError('invalid-argument', 'Use letters or numbers in the shop name.');
      const ref = db.doc(`vendors/${id}`);
      const existing = await ref.get();
      if (existing.exists) {
        if (existing.data()?.createdByKey === input.requestKey) return { vendorId: id }; // a double tap lands once
        throw new HttpsError('already-exists', 'A shop with that name already exists.');
      }
      const clash = await db.collection('vendors').where('code', '==', input.code).limit(1).get();
      if (!clash.empty) throw new HttpsError('already-exists', `The token code ${input.code} is already used by ${String(clash.docs[0]!.data().name)}.`);
      const now = Date.now();
      // Starts paused with an empty menu: the owner adds dishes, then resumes orders.
      await ref.create({
        name: input.name,
        code: input.code,
        status: 'active',
        acceptingOrders: false,
        defaultPrepMin: input.defaultPrepMin,
        fulfilmentMode: 'pickup',
        acceptSlaSec: 180,
        feePct: input.feePct,
        perOrderFeePaise: input.perOrderFeePaise,
        ...(input.fssai ? { fssai: input.fssai } : {}),
        ...(input.gstin ? { gstin: input.gstin } : {}),
        hours: { open: input.open, close: input.close },
        createdByKey: input.requestKey,
        createdAt: now,
        updatedAt: now,
      });
      await Promise.all([
        db.doc(`menus/${id}`).set({ vendorId: id, version: 1, categories: [], updatedAt: now }),
        db.doc(`availability/${id}`).set({ vendorId: id, unavailable: {}, updatedAt: now }),
        ...(input.details ? [shopPrivateRef(id).set({ ...input.details, updatedAt: now, updatedBy: by })] : []),
      ]);
      await audit({ action: 'CREATE_SHOP', vendorId: id, name: input.name, code: input.code });
      return { vendorId: id };
    }

    case 'SAVE_SHOP_DETAILS': {
      const ref = db.doc(`vendors/${input.vendorId}`);
      if (!(await ref.get()).exists) throw new HttpsError('not-found', 'No such shop.');
      const now = Date.now();
      const before = (await shopPrivateRef(input.vendorId).get()).data() ?? {};
      await shopPrivateRef(input.vendorId).set({ ...input.details, updatedAt: now, updatedBy: by }, { merge: true });
      await ref.update({ ...(input.fssai !== undefined ? { fssai: input.fssai || null } : {}), ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}), updatedAt: now });
      // The log says which fields changed, never the account number itself.
      const changed = Object.entries(input.details).filter(([k, v]) => (before[k] ?? '') !== (v ?? '')).map(([k]) => k);
      await audit({ action: 'SAVE_SHOP_DETAILS', vendorId: input.vendorId, summary: changed.length ? `Changed ${changed.join(', ')}` : 'Saved' });
      return { ok: true };
    }

    case 'RESTORE_SHOP': {
      const ref = db.doc(`vendors/${input.vendorId}`);
      const shop = (await ref.get()).data();
      if (!shop) throw new HttpsError('not-found', 'No such shop.');
      if (shop.status === 'active') return { ok: true };
      // Back, but paused: someone at the shop decides when it takes orders.
      await ref.update({ status: 'active', archivedAt: FieldValue.delete(), acceptingOrders: false, pausedUntil: null, pausedBy: 'manager', pauseReason: 'Just added back', updatedAt: Date.now() });
      await audit({ action: 'RESTORE_SHOP', vendorId: input.vendorId, name: shop.name });
      return { ok: true };
    }

    case 'DELETE_SHOP': {
      const ref = db.doc(`vendors/${input.vendorId}`);
      const shop = await ref.get();
      if (!shop.exists) throw new HttpsError('not-found', 'No such shop.');
      if (String(shop.data()?.name ?? '').trim().toLowerCase() !== input.confirmName.trim().toLowerCase()) {
        throw new HttpsError('invalid-argument', 'Type the shop name exactly to confirm.');
      }
      // Someone is waiting for food from this shop, and removing it would leave nobody able to finish or refund it.
      const open = (await db.collection('subOrders').where('vendorId', '==', input.vendorId).where('status', 'in', ['NEW', 'ACCEPTED', 'PREPARING', 'READY']).count().get()).data().count;
      if (open > 0) throw new HttpsError('failed-precondition', `This shop still has ${open} open order${open === 1 ? '' : 's'}. Pause it, let the kitchen finish or cancel them, then remove it.`);
      const owed = await balanceOwed(input.vendorId);
      if (owed > 0 && !input.owedAnyway) throw new HttpsError('failed-precondition', `The court still owes this shop ₹${(owed / 100).toLocaleString('en-IN')}. Pay it first, or confirm that you will pay it later.`, { owedPaise: owed });
      // Every login for the shop goes either way: nobody keeps access to a removed shop.
      // Logins come from two places, so none is missed: the access records, and a full read of the Auth list.
      // If the Auth list cannot be read in time, nothing is deleted (a login left behind would keep access).
      const listed = await allUsers(auth, 90_000);
      if (!listed.complete) throw new HttpsError('deadline-exceeded', 'Could not check every account in time, so nothing was removed. Try again in a minute.');
      const mine = byUid([listed.users, await recordedLogins(auth, input.vendorId)]).filter((u) => claimsOf(u).vendorId === input.vendorId && isRole(claimsOf(u).role));
      for (const u of mine) await auth.deleteUser(u.uid);
      const cleanup = db.batch();
      for (const u of mine) cleanup.delete(accessRef(u.uid));
      await cleanup.commit();

      const history = await db.collection('subOrders').where('vendorId', '==', input.vendorId).limit(1).get();
      if (history.empty) {
        await Promise.all([ref.delete(), db.doc(`menus/${input.vendorId}`).delete(), db.doc(`availability/${input.vendorId}`).delete(), shopPrivateRef(input.vendorId).delete(), db.doc(`staffPins/${input.vendorId}`).delete()]);
        await audit({ action: 'DELETE_SHOP', vendorId: input.vendorId, name: shop.data()?.name, logins: mine.length });
        return { removed: true, archived: false, logins: mine.length };
      }
      // Past orders, payouts and reports still point at this shop, so it is switched off and hidden rather than erased.
      await ref.update({ status: 'suspended', acceptingOrders: false, pausedUntil: null, archivedAt: Date.now(), updatedAt: Date.now() });
      await audit({ action: 'ARCHIVE_SHOP', vendorId: input.vendorId, name: shop.data()?.name, logins: mine.length });
      return { removed: false, archived: true, logins: mine.length };
    }
  }
});

// ─── The emailed link (no sign-in: the token is the proof) ───────────────────────────────────────

const gone = () => new HttpsError('not-found', 'This link has expired or was already used. Ask the court manager for a new one.');

async function loadInvite(token: string) {
  const snap = await inviteRef(sha256(token)).get();
  const d = snap.data();
  if (!d || d.usedAt || typeof d.expiresAt !== 'number' || d.expiresAt < Date.now() || (!isRole(d.role) && d.role !== 'master')) throw gone();
  return { ref: snap.ref, ...(d as { uid: string; email: string; vendorId?: string; role: InviteInfo['role']; level?: MasterLevel }) };
}

export const inspectInvite = onCall({ region: REGION, enforceAppCheck: APP_CHECK_ENFORCE, maxInstances: 5 }, async (req) => {
  limitLocal(`invite-ip:${clientIp(req)}`, 60, 600);
  const parsed = InviteLookupSchema.safeParse(req.data);
  if (!parsed.success) throw gone();
  const invite = await loadInvite(parsed.data.token);
  if (invite.role === 'master') return { email: invite.email, role: 'master', level: invite.level ?? 'viewer', shopName: 'the food court', app: 'console' } satisfies InviteInfo;
  const shop = await db.doc(`vendors/${invite.vendorId}`).get();
  return { email: invite.email, role: invite.role, shopName: String(shop.data()?.name ?? 'your shop'), app: appFor(invite.role) } satisfies InviteInfo;
});

export const completeInvite = onCall({ region: REGION, enforceAppCheck: APP_CHECK_ENFORCE, maxInstances: 5 }, async (req) => {
  limitLocal(`invite-ip:${clientIp(req)}`, 30, 600);
  const parsed = InviteCompleteSchema.safeParse(req.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw issue?.path[0] === 'password' ? new HttpsError('invalid-argument', issue.message) : gone();
  }
  const { token, password } = parsed.data;
  const invite = await loadInvite(token);
  if (password.toLowerCase() === invite.email.toLowerCase()) throw new HttpsError('invalid-argument', 'The password cannot be your email.');
  const auth = authClient();
  const user = await auth.getUser(invite.uid).catch(() => null);
  const c = user ? claimsOf(user) : {};
  const same = invite.role === 'master' ? c.role === 'master' : c.vendorId === invite.vendorId && isRole(c.role);
  if (!user || user.disabled || !same) throw gone();

  // Claim the link first so two taps can't both use it; hand it back if the password change fails.
  const claimed = await db.runTransaction(async (tx) => {
    const fresh = await tx.get(invite.ref);
    if (!fresh.exists || fresh.data()?.usedAt) return false;
    tx.update(invite.ref, { usedAt: Date.now() });
    return true;
  });
  if (!claimed) throw gone();
  try {
    await auth.updateUser(user.uid, { password, emailVerified: true });
    await auth.revokeRefreshTokens(user.uid); // any session from before the password was set ends here
  } catch (err) {
    await invite.ref.update({ usedAt: FieldValue.delete() });
    throw err;
  }
  await (invite.role === 'master' ? db.doc(`teamAccess/${user.uid}`) : accessRef(user.uid)).set({ activatedAt: Date.now() }, { merge: true });
  await db.collection('auditLogs').add({ at: Date.now(), by: invite.email, area: invite.role === 'master' ? 'team' : 'vendor-access', action: 'PASSWORD_SET', vendorId: invite.vendorId ?? null, email: invite.email });
  return { email: invite.email, app: appFor(invite.role) };
});
