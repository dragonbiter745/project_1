import { collection, getDocs, limit, orderBy, query, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { getDb } from './db';
import { ActionError } from './ops';

/** One line of the court's activity log. The server writes them; nobody can change them. */
export interface Activity {
  id: string;
  at: number;
  by: string;
  area: string;
  action?: string;
  summary?: string;
  vendorId?: string;
  [field: string]: unknown;
}

const PAGE = 100;

/** The newest entries, a page at a time. */
export async function listActivity(cursor: QueryDocumentSnapshot | null = null): Promise<{ rows: Activity[]; cursor: QueryDocumentSnapshot | null }> {
  try {
    const snap = await getDocs(query(collection(getDb(), 'auditLogs'), orderBy('at', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE)));
    return { rows: snap.docs.map((d) => ({ ...(d.data() as Omit<Activity, 'id'>), id: d.id }) as Activity), cursor: snap.size === PAGE ? snap.docs[snap.docs.length - 1]! : null };
  } catch (err) {
    throw new ActionError((err as { code?: string }).code === 'permission-denied' ? 'Your login cannot open the activity log.' : 'Could not load the activity log. Try again.');
  }
}
