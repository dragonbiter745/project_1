import * as crypto from 'crypto';
import type { UserRecord } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { INVITE_TTL_HOURS, MASTER_LEVELS, MASTER_LEVEL_LABEL, TeamActionSchema, type MasterLevel, type TeamMember } from '@foodcourt/shared';
import { BRAND_URL, MASTER_URL, REGION, RESEND_API_KEY } from '../config';
import { db } from '../db';
import { limitShared, requireLevel, requireSecondFactor } from '../lib/guard';
import { teamEmail } from '../lib/inviteEmail';
import { sendMail } from '../lib/mailer';
import { accessAuth, allUsers } from './vendorAccess';

const claimsOf = (u: UserRecord) => (u.customClaims ?? {}) as { role?: string; level?: string };
const levelFrom = (u: UserRecord): MasterLevel => {
  const l = claimsOf(u).level;
  return l === undefined ? 'owner' : MASTER_LEVELS.includes(l as MasterLevel) ? (l as MasterLevel) : 'viewer';
};

/**
 * The court's own logins: who may open this console and what each may do. Founders only. Each person gets their own
 * login, so the activity log names people, and finance or view-only logins never see the founders' books.
 */
export const teamAction = onCall({ region: REGION, maxInstances: 5, timeoutSeconds: 60, secrets: [RESEND_API_KEY] }, async (req) => {
  const me = requireLevel(req, ['owner'], 'Only a founder can do this.');
  requireSecondFactor(req);
  await limitShared(`team:${me}`, 60, 300);
  const parsed = TeamActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid request.');
  const input = parsed.data;
  const auth = accessAuth();
  const by = typeof req.auth?.token.email === 'string' ? req.auth.token.email : me;
  const audit = (details: Record<string, unknown>) => db.collection('auditLogs').add({ at: Date.now(), by, area: 'team', ...details });
  const accessRef = (uid: string) => db.collection('teamAccess').doc(uid);

  if (input.action === 'LIST') {
    const listed = await allUsers(auth, 20_000);
    const team = listed.users.filter((u) => claimsOf(u).role === 'master' && u.email);
    const access = new Map<string, FirebaseFirestore.DocumentData>();
    if (team.length) for (const d of await db.getAll(...team.map((u) => accessRef(u.uid)))) if (d.exists) access.set(d.id, d.data()!);
    const members: TeamMember[] = team.map((u) => {
      const a = access.get(u.uid);
      return {
        uid: u.uid,
        email: u.email!,
        level: levelFrom(u),
        status: u.disabled ? 'disabled' : a && !a.activatedAt ? 'invited' : 'active',
        ...(u.metadata.lastSignInTime && (!a || a.activatedAt) ? { lastSignInAt: Date.parse(u.metadata.lastSignInTime) } : {}),
      };
    });
    members.sort((a, b) => MASTER_LEVELS.indexOf(a.level) - MASTER_LEVELS.indexOf(b.level) || a.email.localeCompare(b.email));
    return { members, me };
  }

  if (input.action === 'INVITE') {
    let user = await auth.getUserByEmail(input.email).catch(() => null);
    if (user) {
      if (claimsOf(user).role !== 'master') throw new HttpsError('failed-precondition', 'That email already has a Qrave account. Use a different email for the console.');
      if (user.uid === me) throw new HttpsError('failed-precondition', 'That is your own login.');
      if (user.disabled) throw new HttpsError('failed-precondition', 'That login is switched off. Switch it on first.');
      // An invite never changes what an existing login may do; that has its own button.
    } else {
      // Starts with a random password nobody sees; the person sets their own through the link.
      user = await auth.createUser({ email: input.email, password: crypto.randomBytes(24).toString('base64url'), emailVerified: false });
      await auth.setCustomUserClaims(user.uid, { role: 'master', level: input.level });
    }
    await limitShared(`invite-email:${input.email}`, 5, 3600);
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const known = (await accessRef(user.uid).get()).data();
    const level = claimsOf(user).role === 'master' ? levelFrom(user) : input.level;
    const batch = db.batch();
    if (known?.inviteHash) batch.delete(db.doc(`invites/${known.inviteHash as string}`));
    batch.set(db.doc(`invites/${hash}`), { uid: user.uid, email: input.email, role: 'master', level, kind: known?.activatedAt ? 'reset' : 'invite', createdAt: now, expiresAt: now + INVITE_TTL_HOURS * 3_600_000, by: me });
    batch.set(accessRef(user.uid), { uid: user.uid, email: input.email, level, inviteHash: hash, ...(known ? {} : { invitedAt: now, invitedBy: by }) }, { merge: true });
    await batch.commit();
    await sendMail(teamEmail({ to: input.email, roleLabel: MASTER_LEVEL_LABEL[level], link: `${MASTER_URL.value().replace(/\/+$/, '')}/set-password?t=${token}`, logoUrl: `${BRAND_URL.value().replace(/\/+$/, '')}/qrave-wordmark.png` }));
    await audit({ action: 'INVITE', email: input.email, level });
    return { uid: user.uid };
  }

  // Changing yourself could leave the court with no founder login at all.
  if (input.uid === me) throw new HttpsError('failed-precondition', "You can't change your own login. Ask another founder.");
  const user = await auth.getUser(input.uid).catch(() => null);
  if (!user || claimsOf(user).role !== 'master') throw new HttpsError('not-found', 'No such login.');

  if (input.action === 'SET_LEVEL') {
    await auth.setCustomUserClaims(user.uid, { ...user.customClaims, role: 'master', level: input.level });
    // The old rights live in the old sign-in until it is renewed; signing them out ends that.
    await auth.revokeRefreshTokens(user.uid);
    await accessRef(user.uid).set({ level: input.level }, { merge: true });
    await audit({ action: 'SET_LEVEL', email: user.email, level: input.level, was: levelFrom(user) });
  } else if (input.action === 'SET_ENABLED') {
    await auth.updateUser(user.uid, { disabled: !input.enabled });
    if (!input.enabled) await auth.revokeRefreshTokens(user.uid);
    await audit({ action: input.enabled ? 'ENABLE_LOGIN' : 'DISABLE_LOGIN', email: user.email });
  } else {
    await auth.deleteUser(user.uid);
    const a = (await accessRef(user.uid).get()).data();
    if (a?.inviteHash) await db.doc(`invites/${a.inviteHash as string}`).delete();
    await accessRef(user.uid).delete();
    await audit({ action: 'REMOVE_LOGIN', email: user.email });
  }
  return { ok: true };
});

