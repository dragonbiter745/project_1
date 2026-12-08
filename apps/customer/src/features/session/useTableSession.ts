/**
 * The diner's ordering session. Qrave is website only (Dec 2026): every session is a pickup session from
 * usePickupSession, collected at the shop counter. The `TableSession` name and the `tableId` / `tableLabel`
 * fields stay because the backend's session documents and callables still carry them.
 */
export interface TableSession {
  id: string;
  tableId: string;
  tableLabel: string;
  displayName: string;
  dailyNo: number;
  /** Always `pickup` on the website; `table` only on sessions left over from the old QR flow. */
  kind: 'table' | 'pickup';
}

/** Where the food goes, as shown under sheet titles. */
export function placeLabel(_session: TableSession | null): string {
  return 'Pickup at the counter';
}

const renamers = new Set<(name: string) => void>();

/** Sign-in and profile edits rename the diner's session on the server; show the new name here too. */
export function renameTableSession(name: string | null | undefined): void {
  const clean = name?.trim();
  if (clean) for (const fn of renamers) fn(clean);
}

/** Lets a session hook follow renames made elsewhere (sign-in, profile). Returns the unsubscribe. */
export function onSessionRename(fn: (name: string) => void): () => void {
  renamers.add(fn);
  return () => {
    renamers.delete(fn);
  };
}
