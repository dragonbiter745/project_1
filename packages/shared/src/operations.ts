/**
 * Qrave's own operations data, for the company console only (Dec 2026): the campuses Qrave runs in and
 * the equipment and supplies it owns there. Read and written by the court manager (role `master`) straight
 * from the console; firestore.rules checks the role and the shape of every write.
 */

// ─── Locations (venues/{id}) ────────────────────────────────────────────────

/** The steps a new campus goes through before diners can see it. */
export const LAUNCH_STEPS = [
  { key: 'deal', label: 'Agreement signed', hint: 'Contract with the university or food court owner' },
  { key: 'shops', label: 'Shops signed up', hint: 'At least one shop with a menu, logins and bank details' },
  { key: 'kit', label: 'Tablets and printers sent', hint: 'From Inventory, one set per live shop' },
  { key: 'link', label: 'Website link shared', hint: 'Posters with the order link put up around the court' },
  { key: 'test', label: 'Test day', hint: 'Real orders from the Qrave team, refunded after' },
] as const;

export type LaunchStepKey = (typeof LAUNCH_STEPS)[number]['key'];

/**
 * Fields the console adds to a venue document. All optional: the original venue written by the seed and
 * launch scripts has none of them and counts as live.
 */
export interface VenueOps {
  /** `draft` venues are being set up; diners never see them. Missing means live. */
  status?: 'draft' | 'live';
  /** Where it is, as shown in the console: "Kattigenahalli, Bengaluru". */
  place?: string;
  /** Opening hours shown in the console, "07:00" to "21:30". */
  hours?: { open: string; close: string };
  /** Launch steps done, by key. */
  launch?: Partial<Record<LaunchStepKey, boolean>>;
  createdAt?: number;
  launchedAt?: number;
}

export function launchProgress(v: VenueOps): { done: number; total: number; ready: boolean } {
  const total = LAUNCH_STEPS.length;
  const done = LAUNCH_STEPS.filter((s) => v.launch?.[s.key]).length;
  return { done, total, ready: done === total };
}

// ─── Inventory (inventory/{id}, inventoryLog/{id}) ──────────────────────────

export const INVENTORY_KINDS = ['device', 'supply'] as const;
export type InventoryKind = (typeof INVENTORY_KINDS)[number];

export interface InventoryItem {
  id: string;
  name: string;
  /** What it is for: "Kitchen screen", "80 mm × 50 m". */
  detail: string;
  kind: InventoryKind;
  /** The venue it belongs to; empty for stock kept at the Qrave office. */
  venueId: string;
  /** In use at a shop or a counter. */
  inUse: number;
  /** On the shelf, ready to send out. */
  spare: number;
  /** Order more when spare falls to this. */
  reorderAt: number;
  /** Cost of one, in paise. */
  unitCostPaise: number;
  updatedAt: number;
}

export interface InventoryLogEntry {
  id: string;
  itemId: string;
  itemName: string;
  /** Change to spare stock: positive when stock arrives, negative when it is sent out or written off. */
  spareDelta: number;
  /** Change to the number in use. */
  inUseDelta: number;
  note: string;
  at: number;
  by: string;
}

export function needsReorder(item: Pick<InventoryItem, 'spare' | 'reorderAt'>): boolean {
  return item.spare <= item.reorderAt;
}

/** What everything on hand is worth, in paise. */
export function inventoryValuePaise(items: ReadonlyArray<Pick<InventoryItem, 'inUse' | 'spare' | 'unitCostPaise'>>): number {
  return items.reduce((sum, i) => sum + (i.inUse + i.spare) * i.unitCostPaise, 0);
}
