import { collection, limit, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import { ISSUE_REASONS, type IssueReason } from '@foodcourt/shared';
import { getDb } from './db';

export interface IssueInput {
  orderId: string;
  subOrderId?: string;
  vendorId?: string;
  reason: string;
  text?: string;
}

export interface Complaint {
  id: string;
  number?: string;
  orderId: string;
  subOrderId: string | null;
  vendorId: string | null;
  vendorName?: string | null;
  token?: string | null;
  reason: IssueReason;
  text: string | null;
  uid: string;
  status: 'open' | 'resolved';
  createdAt: number;
  resolvedAt?: number;
  resolvedBy?: string;
  resolution?: string;
  entries?: Array<{ from: 'diner' | 'manager'; reason?: IssueReason; text: string | null; at: number; by?: string }>;
}

/** Diners' complaints for the court manager, newest first. Bounded, and only complaints (not money issues). */
export function watchComplaints(status: Complaint['status'], onRows: (rows: Complaint[]) => void, onError: (message: string) => void): Unsubscribe {
  const q = query(collection(getDb(), 'issues'), where('status', '==', status), where('reason', 'in', [...ISSUE_REASONS]), limit(100));
  return onSnapshot(
    q,
    (snap) => onRows(snap.docs.map((d) => ({ ...(d.data() as Omit<Complaint, 'id'>), id: d.id })).sort((a, b) => b.createdAt - a.createdAt)),
    (err) => onError(err.message)
  );
}
