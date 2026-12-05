// Security fix: every shop login is found however many guest accounts exist, and links and password changes
// go to the address the court issued, not one the account holder moved the login to (audit run-2:
// vendorAccess/allUsers-5000-cap-misses-shop-logins, identity/staff-login-email-change-via-native-auth-endpoint).
import { beforeEach, describe, expect, it } from 'vitest';
import { getAuth } from 'firebase-admin/auth';
import { app, db } from '../src/db';
import { setAccessAuthClient, vendorAccess } from '../src/callable/vendorAccess';
import { shopAdmin, setAuthClient } from '../src/callable/shopAdmin';
import { setMailSender, type Mail } from '../src/lib/mailer';
import { call, resetDb, seed, uniqueUid } from './helpers';

const master = { role: 'master' };
interface FakeUser {
  uid: string;
  email: string;
  password?: string;
  customClaims?: Record<string, unknown>;
  disabled: boolean;
  emailVerified: boolean;
  metadata: { lastSignInTime?: string };
}
let users: Map<string, FakeUser>;
let sent: Mail[];
let n = 0;

const fakeAuth = () => ({
  getUserByEmail: async (email: string) => {
    const u = [...users.values()].find((x) => x.email === email);
    if (!u) throw new Error('auth/user-not-found');
    return u as never;
  },
  getUser: async (uid: string) => {
    const u = users.get(uid);
    if (!u) throw new Error('auth/user-not-found');
    return u as never;
  },
  createUser: async (p: { email: string; password: string }) => {
    const u: FakeUser = { uid: `u${++n}`, email: p.email, password: p.password, disabled: false, emailVerified: false, metadata: {} };
    users.set(u.uid, u);
    return u as never;
  },
  updateUser: async (uid: string, p: { password?: string; disabled?: boolean; emailVerified?: boolean; email?: string }) => {
    const u = users.get(uid)!;
    Object.assign(u, p);
    return u as never;
  },
  setCustomUserClaims: async (uid: string, c: Record<string, unknown>) => {
    users.get(uid)!.customClaims = c;
  },
  deleteUser: async (uid: string) => {
    users.delete(uid);
  },
  listUsers: async (max: number, token?: string) => {
    const all = [...users.values()];
    const start = token ? Number(token) : 0;
    const next = start + max;
    return { users: all.slice(start, next) as never[], pageToken: next < all.length ? String(next) : undefined };
  },
  revokeRefreshTokens: async () => {},
});

const act = (data: unknown) => call<any>(vendorAccess, data, 'm1', master);

describe('shop logins', () => {
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    users = new Map();
    sent = [];
    setAccessAuthClient(fakeAuth);
    setMailSender(async (m) => void sent.push(m));
  });

  it('removing a shop deletes its login even behind 6,000 other accounts', async () => {
    for (let i = 0; i < 6000; i++) users.set(`d${i}`, { uid: `d${i}`, email: `diner${i}@mail.test`, disabled: false, emailVerified: true, metadata: {} });
    users.set('k-sv', { uid: 'k-sv', email: 'kitchen@sv.test', disabled: false, emailVerified: true, metadata: {}, customClaims: { role: 'vendorStaff', vendorId: 'v-sv' } });
    const list = await act({ action: 'LIST' });
    expect(list.logins.map((l: any) => l.uid)).toContain('k-sv');
    await act({ action: 'DELETE_SHOP', vendorId: 'v-sv', confirmName: 'Siddi Vinayaka' });
    expect(users.has('k-sv')).toBe(false);
  }, 60_000);

  it('a login with an access record is listed and removed even if the Auth list misses it', async () => {
    users.set('k-rm', { uid: 'k-rm', email: 'kitchen@rm.test', disabled: false, emailVerified: true, metadata: {}, customClaims: { role: 'vendorStaff', vendorId: 'v-rm' } });
    await db.doc('vendorAccess/k-rm').set({ uid: 'k-rm', email: 'kitchen@rm.test', vendorId: 'v-rm', role: 'vendorStaff', activatedAt: 1 });
    const base = fakeAuth();
    setAccessAuthClient(() => ({ ...base, listUsers: async () => ({ users: [] as never[], pageToken: undefined }) }) as never);
    expect((await act({ action: 'LIST' })).logins.map((l: any) => l.uid)).toEqual(['k-rm']);
    await act({ action: 'DELETE_SHOP', vendorId: 'v-rm', confirmName: 'Roll Me' });
    expect(users.has('k-rm')).toBe(false);
  });

  it('a resend goes to the issued address and puts the login back on it', async () => {
    users.set('k-rm', { uid: 'k-rm', email: 'leaver@elsewhere.dev', disabled: false, emailVerified: true, metadata: {}, customClaims: { role: 'vendorStaff', vendorId: 'v-rm' } });
    await db.doc('vendorAccess/k-rm').set({ uid: 'k-rm', email: 'kitchen@rollme.in', vendorId: 'v-rm', role: 'vendorStaff', activatedAt: 1 });
    await act({ action: 'RESEND', uid: 'k-rm' });
    expect(sent.map((m) => m.to)).toEqual(['kitchen@rollme.in']);
    expect(users.get('k-rm')!.email).toBe('kitchen@rollme.in');
    expect((await db.doc('vendorAccess/k-rm').get()).data()!.email).toBe('kitchen@rollme.in');
  });
});

describe.skipIf(!process.env.FIREBASE_AUTH_EMULATOR_HOST)('kitchen password change by the owner (Auth emulator)', () => {
  beforeEach(async () => {
    await resetDb();
    await seed({ paymentsEnabled: true });
    setAuthClient(() => getAuth(app));
    await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`, { method: 'DELETE' });
  });

  it('finds a login whose email was moved by its issued address, and moves it back', async () => {
    const auth = getAuth(app);
    const u = await auth.createUser({ email: 'kitchen-fix@shop.test', password: 'Shared-Pass-1' });
    await auth.setCustomUserClaims(u.uid, { role: 'vendorStaff', vendorId: 'v-rm' });
    await db.doc(`vendorAccess/${u.uid}`).set({ uid: u.uid, email: 'kitchen-fix@shop.test', vendorId: 'v-rm', role: 'vendorStaff', activatedAt: 1 });
    await auth.updateUser(u.uid, { email: 'leaver-fix@elsewhere.dev' }); // what the holder did through Firebase's own endpoint
    const owner = { role: 'vendorFinance', vendorId: 'v-rm', email: 'owner@shop.test' };
    await call(shopAdmin, { action: 'SET_KITCHEN_PASSWORD', kitchenEmail: 'kitchen-fix@shop.test', password: 'Owner-Rotated-2' }, uniqueUid('owner'), owner);
    expect((await auth.getUser(u.uid)).email).toBe('kitchen-fix@shop.test');
  });
});
