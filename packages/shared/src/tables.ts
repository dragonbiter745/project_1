/** Every order is placed on the website: collected at the shop counter with a token. */
export const PICKUP_TABLE_ID = 'pickup';
export const PICKUP_TABLE_LABEL = 'Pickup';

/** "Pickup"; "Table T-14" only on orders from before December 2026, when Qrave had table codes. */
export function placeName(o: { tableId?: string; tableLabel: string }): string {
  return o.tableId === PICKUP_TABLE_ID || o.tableLabel === PICKUP_TABLE_LABEL ? PICKUP_TABLE_LABEL : `Table ${o.tableLabel}`;
}
