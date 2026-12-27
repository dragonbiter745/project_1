import * as crypto from 'crypto';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FAVOURITE_TAG, ShopAdminActionSchema, getIstDateKey, type MenuCategory, type MenuItem, type ShopAdminInput, type Vendor, type VendorMenu } from '@foodcourt/shared';
import { REGION, projectId } from '../config';
import { app, db } from '../db';
import { RUNNERS, levelOf, limitShared, requireUid, roleOf } from '../lib/guard';
import { listStaff, removeStaff, saveStaff } from '../lib/pins';

// Tests swap this for a fake: the Auth emulator is not part of the test run.
let authClient: () => Pick<Auth, 'getUserByEmail' | 'getUser' | 'updateUser' | 'revokeRefreshTokens'> = () => getAuth(app);
export const setAuthClient = (fn: typeof authClient) => {
  authClient = fn;
};

/** A menu is one document; this keeps it far below Firestore's 1 MB limit. */
const MAX_ITEMS = 300;
const MAX_CATEGORIES = 30;

const hash = (s: string, n = 16) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);

const OWN_BUCKETS = new Set(
  [
    (() => {
      try {
        return (JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as { storageBucket?: string }).storageBucket;
      } catch {
        return undefined;
      }
    })(),
    `${projectId()}.firebasestorage.app`,
    `${projectId()}.appspot.com`,
  ].filter((b): b is string => Boolean(b))
);

/** Photos and logos must be this shop's own uploads in Firebase Storage, never a link to somewhere else. */
function ownUpload(url: string | null | undefined, vendorId: string): boolean {
  if (!url) return true;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hostname !== 'firebasestorage.googleapis.com') return false;
    // /v0/b/<bucket>/o/<object>: the bucket must be this project's, or a photo could point at anyone's files.
    const bucket = decodeURIComponent(u.pathname.split('/b/')[1]?.split('/')[0] ?? '');
    if (!OWN_BUCKETS.has(bucket)) return false;
    const name = decodeURIComponent(u.pathname.split('/o/')[1] ?? '');
    return name.startsWith(`menus/${vendorId}/`) && !name.includes('..');
  } catch {
    return false;
  }
}

const fail = (code: 'invalid-argument' | 'not-found' | 'failed-precondition', message: string): never => {
  throw new HttpsError(code, message);
};

function applyMenu(menu: VendorMenu, input: ShopAdminInput, vendorId: string): { menu: VendorMenu; summary: string; clearedStock?: string } {
  const categories: MenuCategory[] = (menu.categories ?? []).map((c) => ({ ...c, items: c.items.map((i) => ({ ...i })) }));
  const count = () => categories.reduce((n, c) => n + c.items.length, 0);
  const find = (id: string) => categories.find((c) => c.id === id);
  const next = (summary: string, clearedStock?: string) => ({ menu: { ...menu, categories }, summary, clearedStock });

  switch (input.action) {
    case 'SAVE_ITEM': {
      if (!ownUpload(input.imageUrl, vendorId)) fail('invalid-argument', 'Upload the photo from this page again.');
      const target = find(input.categoryId) ?? fail('not-found', 'That section no longer exists. Reload the menu.');
      const itemId = input.itemId ?? `i${hash(`${vendorId}:${input.requestKey}`)}`;
      const existing = categories.flatMap((c) => c.items).find((i) => i.id === itemId);
      if (input.itemId && !existing) fail('not-found', 'That dish was removed. Reload the menu.');
      if (!existing && count() >= MAX_ITEMS) fail('failed-precondition', `A menu can hold ${MAX_ITEMS} dishes.`);
      const sameSection = target.items.some((i) => i.id === itemId);
      // Tags carry over; the Favourites mark changes only when the page sends it.
      const others = (existing?.tags ?? []).filter((t) => t !== FAVOURITE_TAG);
      const wasFavourite = Boolean(existing?.tags?.includes(FAVOURITE_TAG));
      const tags = (input.favourite ?? wasFavourite) ? [...others, FAVOURITE_TAG] : others;
      const item: MenuItem = {
        id: itemId,
        name: input.name,
        pricePaise: input.pricePaise,
        veg: input.veg,
        // A dish keeps its place when only edited; one moved to another section goes to its end.
        sort: existing && sameSection ? existing.sort : target.items.reduce((m, i) => Math.max(m, i.sort), 0) + 1,
        ...(input.desc ? { desc: input.desc } : {}),
        ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
        ...(input.prepMin ? { prepMin: input.prepMin } : {}),
        ...(tags.length ? { tags } : {}),
        // Left out by an older page: what the shop said before stays. null clears it back to "not said".
        ...(input.allergens === undefined ? (existing?.allergens ? { allergens: existing.allergens } : {}) : input.allergens ? { allergens: [...new Set(input.allergens)] } : {}),
      };
      for (const c of categories) c.items = c.items.filter((i) => i.id !== itemId);
      target.items.push(item);
      target.items.sort((a, b) => a.sort - b.sort);
      return next(existing ? `Edited ${item.name}` : `Added ${item.name}`);
    }
    case 'DELETE_ITEM': {
      const owner = categories.find((c) => c.items.some((i) => i.id === input.itemId));
      if (!owner) return next('Dish was already removed');
      const name = owner.items.find((i) => i.id === input.itemId)!.name;
      owner.items = owner.items.filter((i) => i.id !== input.itemId);
      return next(`Removed ${name}`, input.itemId);
    }
    case 'SAVE_CATEGORY': {
      const existing = input.categoryId ? find(input.categoryId) : undefined;
      if (input.categoryId && !existing) fail('not-found', 'That section no longer exists. Reload the menu.');
      const meals = input.meals ? [...new Set(input.meals)] : undefined;
      if (existing) {
        const renamed = existing.name !== input.name;
        existing.name = input.name;
        if (meals) existing.meals = meals;
        return next(renamed ? `Renamed section to ${input.name}` : `Updated section ${input.name}`);
      }
      const id = `c${hash(`${vendorId}:${input.requestKey}`)}`;
      if (categories.some((c) => c.id === id)) return next(`Added section ${input.name}`);
      if (categories.length >= MAX_CATEGORIES) fail('failed-precondition', `A menu can hold ${MAX_CATEGORIES} sections.`);
      categories.push({ id, name: input.name, sort: categories.reduce((m, c) => Math.max(m, c.sort), 0) + 1, items: [], ...(meals ? { meals } : {}) });
      return next(`Added section ${input.name}`);
    }
    case 'DELETE_CATEGORY': {
      const c = find(input.categoryId);
      if (!c) return next('Section was already removed');
      if (c.items.length) fail('failed-precondition', 'Move or remove the dishes in this section first.');
      categories.splice(categories.indexOf(c), 1);
      return next(`Removed section ${c.name}`);
    }
    case 'REORDER': {
      const list: Array<{ id: string; sort: number }> | undefined = input.categoryId ? find(input.categoryId)?.items : categories;
      if (!list) return fail('not-found', 'That section no longer exists. Reload the menu.');
      const rank = new Map(input.ids.map((id, i) => [id, i]));
      // Anything the page did not know about (added on another phone) keeps its place at the end.
      list.sort((a, b) => (rank.get(a.id) ?? 1e6 + a.sort) - (rank.get(b.id) ?? 1e6 + b.sort));
      list.forEach((x, i) => (x.sort = i + 1));
      return next(input.categoryId ? 'Reordered dishes' : 'Reordered sections');
    }
    default:
      return fail('invalid-argument', 'Not a menu action.');
  }
}

/** This shop's kitchen logins that still exist. */
async function kitchenLogins(vendorId: string) {
  const auth = authClient();
  const logins = await db.collection('vendorAccess').where('vendorId', '==', vendorId).limit(50).get();
  const users = await Promise.all(logins.docs.map((d) => auth.getUser(d.id).catch(() => null)));
  return users.filter((u): u is NonNullable<typeof u> => {
    const c = (u?.customClaims ?? {}) as { role?: string; vendorId?: string };
    return Boolean(u) && c.vendorId === vendorId && (c.role === 'vendorAdmin' || c.role === 'vendorStaff');
  });
}

/**
 * The shop owner's controls: menu (dishes, prices, photos, sections), shop settings and the
 * kitchen login's password. One shop only, taken from the sign-in's claims; the court manager may
 * pass a vendorId. The server re-validates everything, so the page can never set odd prices.
 * Every action is safe to repeat: ids come from requestKey and writes are whole-state.
 */
export const shopAdmin = onCall({ region: REGION, maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const uid = requireUid(req);
  const { role, vendorId: own } = roleOf(req);
  const asked = typeof (req.data as { vendorId?: unknown })?.vendorId === 'string' ? (req.data as { vendorId: string }).vendorId : null;
  const vendorId = role === 'vendorFinance' ? own : levelOf(req) !== null && RUNNERS.includes(levelOf(req)!) ? asked : null;
  if (!vendorId) throw new HttpsError('permission-denied', "Only the shop's admin login can do this.");
  await limitShared(`shop-admin:${uid}`, 120, 300);
  const parsed = ShopAdminActionSchema.safeParse(req.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid request.');
  const input = parsed.data;
  const by = typeof req.auth?.token.email === 'string' ? req.auth.token.email : uid;
  const audit = (details: Record<string, unknown>) => db.collection('auditLogs').add({ at: Date.now(), by, area: 'shop-admin', vendorId, ...details });

  const vendorRef = db.doc(`vendors/${vendorId}`);
  const shopSnap = await vendorRef.get();
  if (!shopSnap.exists) throw new HttpsError('not-found', 'No such shop.');
  const current = shopSnap.data() as Vendor;

  if (input.action === 'SIGN_OUT_KITCHENS') {
    await limitShared(`kitchen-password:${vendorId}`, 10, 3600);
    const kitchens = await kitchenLogins(vendorId);
    const auth = authClient();
    for (const user of kitchens) await auth.revokeRefreshTokens(user.uid);
    const count = kitchens.length;
    await audit({ action: 'SIGN_OUT_KITCHENS', summary: `Signed ${count} kitchen login${count === 1 ? '' : 's'} out on every device` });
    return { ok: true, count };
  }
  if (input.action === 'LIST_STAFF') {
    const [staff, kitchens] = await Promise.all([listStaff(vendorId), kitchenLogins(vendorId)]);
    return { ok: true, staff, kitchens: kitchens.flatMap((u) => (u.email ? [u.email] : [])).sort() };
  }
  if (input.action === 'SAVE_STAFF') {
    const staff = await saveStaff(vendorId, { id: input.staffId, name: input.name, canApprove: input.canApprove, ...(input.pin ? { pin: input.pin } : {}) });
    await audit({ action: 'SAVE_STAFF', summary: `Saved ${input.name}${input.canApprove ? ' (can approve cash back)' : ''}${input.pin ? ', new PIN' : ''}` });
    return { ok: true, staff };
  }
  if (input.action === 'REMOVE_STAFF') {
    const name = (await listStaff(vendorId)).find((m) => m.id === input.staffId)?.name ?? input.staffId;
    const staff = await removeStaff(vendorId, input.staffId);
    await audit({ action: 'REMOVE_STAFF', summary: `Removed ${name}` });
    return { ok: true, staff };
  }

  if (input.action === 'UPDATE_SETTINGS') {
    if (input.open === input.close) throw new HttpsError('invalid-argument', 'Opening and closing time cannot be the same.');
    if (!ownUpload(input.logoUrl, vendorId)) throw new HttpsError('invalid-argument', 'Upload the logo from this page again.');
    await vendorRef.update({
      // Weekly days off and holidays stay as they are when an older page saves without them.
      hours: {
        open: input.open,
        close: input.close,
        ...((input.week ?? current.hours?.week) ? { week: input.week ?? current.hours?.week } : {}),
        ...((input.holidays ?? current.hours?.holidays) ? { holidays: [...new Set(input.holidays ?? current.hours?.holidays ?? [])].filter((d) => d >= getIstDateKey()).sort() } : {}),
      },
      ...(input.counterNote !== undefined ? { counterNote: input.counterNote || null } : {}),
      ...(input.fssai !== undefined ? { fssai: input.fssai || null } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
      defaultPrepMin: input.defaultPrepMin,
      fulfilmentMode: input.fulfilmentMode,
      logoUrl: input.logoUrl ? input.logoUrl : FieldValue.delete(),
      updatedAt: Date.now(),
    });
    await audit({ action: 'UPDATE_SETTINGS', summary: `Hours ${input.open}-${input.close}, prep ${input.defaultPrepMin} min, ${input.fulfilmentMode}` });
    return { ok: true };
  }

  if (input.action === 'SET_SPECIAL') {
    if (input.itemId === null) {
      await vendorRef.update({ special: FieldValue.delete(), updatedAt: Date.now() });
      await audit({ action: 'SET_SPECIAL', summary: "Cleared today's special" });
      return { ok: true };
    }
    const menuSnap = await db.doc(`menus/${vendorId}`).get();
    const dish = ((menuSnap.data() as VendorMenu | undefined)?.categories ?? []).flatMap((c) => c.items).find((i) => i.id === input.itemId);
    if (!dish) throw new HttpsError('not-found', 'That dish is not on the menu.');
    let until: number | undefined;
    if (input.until) {
      const shop = (await vendorRef.get()).data() as { hours?: { close?: string } } | undefined;
      const clock = input.until === 'noon' ? '12:00' : input.until === 'three' ? '15:00' : shop?.hours?.close ?? '21:00';
      // India time has no daylight saving: the clock time today, as an instant.
      until = Date.parse(`${getIstDateKey()}T${clock}:00+05:30`);
      if (until <= Date.now()) throw new HttpsError('invalid-argument', 'That time has already passed today. Pick a later one, or leave it on until you switch it off.');
    }
    await vendorRef.update({ special: { itemId: dish.id, ...(input.note ? { note: input.note } : {}), setAt: Date.now(), ...(until ? { until } : {}) }, updatedAt: Date.now() });
    await audit({ action: 'SET_SPECIAL', summary: `Today's special: ${dish.name}` });
    return { ok: true };
  }

  if (input.action === 'SET_KITCHEN_PASSWORD') {
    await limitShared(`kitchen-password:${vendorId}`, 10, 3600);
    const auth = authClient();
    let user = await auth.getUserByEmail(input.kitchenEmail).catch(() => null);
    if (!user) {
      // The login's email may have been changed away from the one the owner knows: find it by its issued address.
      const issued = await db.collection('vendorAccess').where('email', '==', input.kitchenEmail).where('vendorId', '==', vendorId).limit(1).get();
      if (issued.docs[0]) user = await auth.getUser(issued.docs[0].id).catch(() => null);
    }
    const claims = (user?.customClaims ?? {}) as { role?: string; vendorId?: string };
    // The same message for "no such account" and "someone else's account": no way to probe emails.
    if (!user || claims.vendorId !== vendorId || (claims.role !== 'vendorAdmin' && claims.role !== 'vendorStaff')) {
      throw new HttpsError('not-found', 'No kitchen login for this shop uses that email.');
    }
    // The new password goes with the issued email: whoever moved the login to their own inbox loses its recovery.
    const moved = typeof user.email === 'string' && user.email.toLowerCase() !== input.kitchenEmail;
    try {
      await auth.updateUser(user.uid, { password: input.password, ...(moved ? { email: input.kitchenEmail, emailVerified: false } : {}) });
    } catch (err) {
      if ((err as { code?: string }).code === 'auth/email-already-exists') throw new HttpsError('failed-precondition', 'That email now belongs to another account. Ask the court manager to set up the kitchen login again.');
      throw err;
    }
    if (moved) await auth.revokeRefreshTokens(user.uid);
    const accessDoc = db.doc(`vendorAccess/${user.uid}`);
    const hadRecord = (await accessDoc.get()).exists;
    await accessDoc.set({ uid: user.uid, email: input.kitchenEmail, vendorId, role: claims.role, ...(hadRecord ? {} : { activatedAt: Date.now(), legacy: true }) }, { merge: true });
    await audit({ action: 'SET_KITCHEN_PASSWORD', summary: `Changed the password of ${input.kitchenEmail}` });
    return { ok: true };
  }

  const menuRef = db.doc(`menus/${vendorId}`);
  const availRef = db.doc(`availability/${vendorId}`);
  const result = await db.runTransaction(async (tx) => {
    const [menuSnap, availSnap] = await Promise.all([tx.get(menuRef), tx.get(availRef)]);
    const menu = (menuSnap.exists ? menuSnap.data() : { vendorId, version: 0, categories: [], updatedAt: 0 }) as VendorMenu;
    const out = applyMenu(menu, input, vendorId);
    tx.set(menuRef, { ...out.menu, vendorId, version: (menu.version ?? 0) + 1, updatedAt: Date.now() });
    if (out.clearedStock && availSnap.exists) tx.update(availRef, { [`unavailable.${out.clearedStock}`]: FieldValue.delete(), updatedAt: Date.now() });
    return out;
  });
  await audit({ action: input.action, summary: result.summary });
  return { ok: true, menu: result.menu };
});
