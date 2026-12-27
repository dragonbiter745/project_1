/** The diner's ordering session for today: ordered on the website, collected at the shop counter. */
export interface PickupSession {
  id: string;
  /** The backend's session and order documents still carry these two; always the pickup counter. */
  tableId: string;
  tableLabel: string;
  displayName: string;
}

const renamers = new Set<(name: string) => void>();

/** Sign-in and profile edits rename the diner's session on the server; show the new name here too. */
export function renameSession(name: string | null | undefined): void {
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
