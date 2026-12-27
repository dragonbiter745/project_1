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
  pickupCode?: string | null;
  customerName?: string | null;
  dishes?: string | null;
  reason: IssueReason;
  text: string | null;
  uid: string;
  status: 'open' | 'resolved';
  createdAt: number;
  resolvedAt?: number;
  resolvedBy?: string;
  resolution?: string;
  /** This customer's other complaints and shop-paid refunds in the 90 days before this one. */
  priorComplaints?: number;
  priorRefunds?: number;
  entries?: Array<{ from: 'diner' | 'manager' | 'shop'; reason?: IssueReason; text: string | null; at: number; by?: string }>;
}

/** Diners' complaints, newest first: one shop's (`vendorId`) for that shop, or every shop's for the court manager. Bounded, and only complaints (not money issues). */
export function watchComplaints(vendorId: string | null, status: Complaint['status'], onRows: (rows: Complaint[]) => void, onError: (message: string) => void): Unsubscribe {
  const q = query(collection(getDb(), 'issues'), ...(vendorId ? [where('vendorId', '==', vendorId)] : []), where('status', '==', status), where('reason', 'in', [...ISSUE_REASONS]), limit(100));
  return onSnapshot(
    q,
    (snap) => onRows(snap.docs.map((d) => ({ ...(d.data() as Omit<Complaint, 'id'>), id: d.id })).sort((a, b) => b.createdAt - a.createdAt)),
    (err) => onError(err.message)
  );
}
