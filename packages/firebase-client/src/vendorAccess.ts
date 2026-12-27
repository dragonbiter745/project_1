import { doc, getDoc } from 'firebase/firestore';
import type { InviteInfo, MasterLevel, ShopPrivate, TeamActionInput, TeamMember, VendorAccessInput, VendorAccessList, VendorLoginRole } from '@foodcourt/shared';
import { getDb } from './db';
import { getFunctionsClient, httpsCallable } from './functions';
import { ActionError } from './ops';
import { staffSignIn } from './staff';

// Vendor logins by email. The court manager's console calls vendorAccess (master only on the server).
// The emailed link opens the kitchen or shop-admin site, which calls inspectInvite and completeInvite
// with no sign-in: the one-time token in the link is the proof.

function message(err: unknown): string {
  const e = err as { code?: string; message?: string };
  if (e?.code === 'functions/unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine)) return 'No connection. Check the network and try again.';
  return e?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Try again.';
}

async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new ActionError(message(err), (err as { details?: unknown })?.details);
  }
}

const act = <T>(data: VendorAccessInput) => guarded(async () => (await httpsCallable<unknown, T>(getFunctionsClient(), 'vendorAccess')(data)).data);

export const listVendorLogins = () => act<VendorAccessList>({ action: 'LIST' });
export const inviteVendorLogin = (email: string, vendorId: string, role: VendorLoginRole) => act<{ uid: string }>({ action: 'INVITE', email, vendorId, role });
export const resendVendorLogin = (uid: string) => act<{ ok: true }>({ action: 'RESEND', uid });
export const setVendorLoginEnabled = (uid: string, enabled: boolean) => act<{ ok: true }>({ action: 'SET_ENABLED', uid, enabled });
export const removeVendorLogin = (uid: string) => act<{ ok: true }>({ action: 'REMOVE_LOGIN', uid });
type NewShop = Omit<Extract<VendorAccessInput, { action: 'CREATE_SHOP' }>, 'action'>;
export const createShop = (shop: NewShop) => act<{ vendorId: string }>({ action: 'CREATE_SHOP', ...shop });
/** `owedAnyway`: the manager has seen that the court still owes this shop money (the first try says how much). */
export const deleteShop = (vendorId: string, confirmName: string, owedAnyway = false) =>
  act<{ removed: boolean; archived: boolean; logins: number }>({ action: 'DELETE_SHOP', vendorId, confirmName, ...(owedAnyway ? { owedAnyway } : {}) });
export const restoreShop = (vendorId: string) => act<{ ok: true }>({ action: 'RESTORE_SHOP', vendorId });

export type ShopDetailsInput = Omit<Extract<VendorAccessInput, { action: 'SAVE_SHOP_DETAILS' }>, 'action'>;
export const saveShopDetails = (input: ShopDetailsInput) => act<{ ok: true }>({ action: 'SAVE_SHOP_DETAILS', ...input });
/** Bank and legal details; the rules let the court (not view-only logins) and the shop's own owner read them. */
export const getShopPrivate = (vendorId: string) => guarded(async () => ((await getDoc(doc(getDb(), 'shopPrivate', vendorId))).data() as ShopPrivate | undefined) ?? {});

// ─── The court's own logins (founders only on the server) ──────────────────────────────────────

const team = <T>(data: TeamActionInput) => guarded(async () => (await httpsCallable<unknown, T>(getFunctionsClient(), 'teamAction')(data)).data);
export const listTeam = () => team<{ members: TeamMember[]; me: string }>({ action: 'LIST' });
export const inviteTeam = (email: string, level: MasterLevel) => team<{ uid: string }>({ action: 'INVITE', email, level });
export const setTeamLevel = (uid: string, level: MasterLevel) => team<{ ok: true }>({ action: 'SET_LEVEL', uid, level });
export const setTeamEnabled = (uid: string, enabled: boolean) => team<{ ok: true }>({ action: 'SET_ENABLED', uid, enabled });
export const removeTeam = (uid: string) => team<{ ok: true }>({ action: 'REMOVE', uid });

// ─── The emailed set-password link ─────────────────────────────────────────────────────────────

export const lookupInvite = (token: string) => guarded(async () => (await httpsCallable<unknown, InviteInfo>(getFunctionsClient(), 'inspectInvite')({ token })).data);

/** Sets the password, then signs the person in with it so they land straight in their app. */
export async function finishInvite(token: string, password: string): Promise<InviteInfo['app']> {
  const res = await guarded(async () => (await httpsCallable<unknown, { email: string; app: InviteInfo['app'] }>(getFunctionsClient(), 'completeInvite')({ token, password })).data);
  await staffSignIn(res.email, password);
  return res.app;
}
