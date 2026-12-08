import { collection, doc, getDocs, limit, orderBy, query, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import type { InventoryItem, InventoryLogEntry, LaunchStepKey, Venue, VenueOps } from '@foodcourt/shared';
import { getAuthClient } from './auth';
import { getDb } from './db';
import { ActionError } from './ops';

// Company console: campuses (venues/) and Qrave's own equipment and supplies (inventory/, inventoryLog/).
// The court manager writes these directly; firestore.rules checks the role and every field.

export type Location = Venue & VenueOps;

function message(err: unknown): string {
  const e = err as { code?: string; message?: string };
  if (e?.code === 'permission-denied') return 'Only the Qrave team can change this.';
  if (e?.code === 'unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine)) return 'No connection. Check the network and try again.';
  return e?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Try again.';
}

async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new ActionError(message(err));
  }
}

const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ─── Locations ──────────────────────────────────────────────────────────────

export const listLocations = () =>
  guarded(async () => {
    const snap = await getDocs(collection(getDb(), 'venues'));
    return snap.docs.map((d) => ({ ...(d.data() as Location), id: d.id }));
  });

export interface NewLocation {
  name: string;
  place: string;
  open: string;
  close: string;
}

/** A new campus starts as a draft with no launch steps done. */
export const createLocation = (input: NewLocation) =>
  guarded(async () => {
    const id = newId('venue');
    const venue: Location = {
      id,
      name: input.name.trim(),
      timezone: 'Asia/Kolkata',
      taxConfig: { gstPct: 5, taxInclusive: true },
      sessionTtlMin: 180,
      status: 'draft',
      place: input.place.trim(),
      hours: { open: input.open, close: input.close },
      launch: {},
      createdAt: Date.now(),
    };
    await setDoc(doc(getDb(), 'venues', id), venue);
    return venue;
  });

export const setLaunchStep = (venueId: string, step: LaunchStepKey, done: boolean) =>
  guarded(() => updateDoc(doc(getDb(), 'venues', venueId), { [`launch.${step}`]: done }));

/** Makes a draft campus live. Only call once every launch step is done (the console checks). */
export const launchLocation = (venueId: string) =>
  guarded(() => updateDoc(doc(getDb(), 'venues', venueId), { status: 'live', launchedAt: Date.now() }));

// ─── Inventory ──────────────────────────────────────────────────────────────

export const listInventory = () =>
  guarded(async () => {
    const snap = await getDocs(query(collection(getDb(), 'inventory'), limit(500)));
    return snap.docs.map((d) => d.data() as InventoryItem).sort((a, b) => a.name.localeCompare(b.name));
  });

export const listInventoryLog = (max = 30) =>
  guarded(async () => {
    const snap = await getDocs(query(collection(getDb(), 'inventoryLog'), orderBy('at', 'desc'), limit(max)));
    return snap.docs.map((d) => d.data() as InventoryLogEntry);
  });

export type InventoryDraft = Omit<InventoryItem, 'id' | 'updatedAt'>;

function who(): string {
  const email = getAuthClient().currentUser?.email;
  if (!email) throw new ActionError('Sign in again to change stock.');
  return email;
}

/** Adds an item, or saves changes to one. Changes to the counts are written to the stock history too. */
export const saveInventoryItem = (draft: InventoryDraft, existing?: InventoryItem, note = '') =>
  guarded(async () => {
    const by = who();
    const now = Date.now();
    const id = existing?.id ?? newId('inv');
    const item: InventoryItem = { ...draft, id, updatedAt: now };
    const spareDelta = item.spare - (existing?.spare ?? 0);
    const inUseDelta = item.inUse - (existing?.inUse ?? 0);
    const batch = writeBatch(getDb());
    batch.set(doc(getDb(), 'inventory', id), item);
    if (spareDelta !== 0 || inUseDelta !== 0) {
      const logId = newId('log');
      const entry: InventoryLogEntry = {
        id: logId,
        itemId: id,
        itemName: item.name,
        spareDelta,
        inUseDelta,
        note: (note || (existing ? 'Counts updated' : 'Added to inventory')).slice(0, 200),
        at: now,
        by,
      };
      batch.set(doc(getDb(), 'inventoryLog', logId), entry);
    }
    await batch.commit();
    return item;
  });

/** Moves spare stock into use at a shop (positive `n`), or back to the shelf (negative). */
export async function sendOut(item: InventoryItem, n: number, note: string): Promise<InventoryItem> {
  if (n > item.spare) throw new ActionError(`Only ${item.spare} spare.`);
  if (-n > item.inUse) throw new ActionError(`Only ${item.inUse} in use.`);
  const { id: _id, updatedAt: _u, ...draft } = item;
  return saveInventoryItem({ ...draft, spare: item.spare - n, inUse: item.inUse + n }, item, note);
}
