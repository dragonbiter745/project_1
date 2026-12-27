import type { OrderStatus, SubOrderStatus } from './types';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  CREATED: ['PENDING_PAYMENT', 'CANCELLED'],
  PENDING_PAYMENT: ['PAID', 'FAILED', 'EXPIRED', 'CANCELLED'],
  PAID: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED'],
  FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  EXPIRED: ['CANCELLED'],
  COMPLETED: ['PARTIALLY_REFUNDED'],
  PARTIALLY_REFUNDED: ['REFUNDED'],
  REFUNDED: [],
  CANCELLED: [],
};

export const ALLOWED_SUB_ORDER_TRANSITIONS: Record<
  SubOrderStatus,
  SubOrderStatus[]
> = {
  NEW: ['ACCEPTED', 'REJECTED', 'TIMED_OUT', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'ACCEPTED', 'NEW', 'CANCELLED'], // ACCEPTED and NEW: undo within the undo window
  READY: ['COLLECTED', 'PREPARING'],
  COLLECTED: [],
  REJECTED: [],
  TIMED_OUT: [],
  CANCELLED: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionSubOrder(
  from: SubOrderStatus,
  to: SubOrderStatus
): boolean {
  return ALLOWED_SUB_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function deriveParentOrderStatus(
  subOrders: Array<{ status: SubOrderStatus; refund?: { status: string } }>
): OrderStatus {
  if (subOrders.length === 0) return 'PENDING_PAYMENT';

  const allCollected = subOrders.every((s) => s.status === 'COLLECTED');
  if (allCollected) return 'COMPLETED';

  const anyRefunded = subOrders.some(
    (s) =>
      s.status === 'REJECTED' ||
      s.status === 'TIMED_OUT' ||
      s.status === 'CANCELLED' ||
      s.refund?.status === 'PROCESSED'
  );
  // Every part failed: the whole payment goes back, so say "refunded", not "part refunded".
  if (subOrders.every((s) => s.status === 'REJECTED' || s.status === 'TIMED_OUT' || s.status === 'CANCELLED')) return 'REFUNDED';
  if (anyRefunded) return 'PARTIALLY_REFUNDED';

  return 'PAID';
}

/** The statuses a kitchen action walks through, in order. ACCEPT passes ACCEPTED straight into PREPARING. */
export const VENDOR_ACTION_STEPS: Record<'ACCEPT' | 'UNDO_ACCEPT' | 'READY' | 'UNDO_READY' | 'COLLECTED' | 'NOT_COLLECTED' | 'REJECT' | 'CANCEL', SubOrderStatus[]> = {
  ACCEPT: ['ACCEPTED', 'PREPARING'],
  UNDO_ACCEPT: ['NEW'],
  READY: ['READY'],
  UNDO_READY: ['PREPARING'],
  COLLECTED: ['COLLECTED'],
  // Nobody came: the ticket closes like a collected one (the food was made and paid for) and is flagged.
  NOT_COLLECTED: ['COLLECTED'],
  REJECT: ['REJECTED'],
  CANCEL: ['CANCELLED'],
};

/**
 * Where each action may start. The machine alone is too loose here: it allows PREPARING → ACCEPTED as
 * an undo, which would let a double-tapped Accept re-run on a ticket already cooking.
 */
export const VENDOR_ACTION_FROM: Record<keyof typeof VENDOR_ACTION_STEPS, SubOrderStatus[]> = {
  ACCEPT: ['NEW'],
  UNDO_ACCEPT: ['PREPARING'],
  READY: ['ACCEPTED', 'PREPARING'],
  UNDO_READY: ['READY'],
  COLLECTED: ['READY'],
  NOT_COLLECTED: ['READY'],
  REJECT: ['NEW'],
  CANCEL: ['NEW', 'ACCEPTED', 'PREPARING'],
};

/** Accept can be undone this long; after that the kitchen uses "Can't make". */
export const UNDO_ACCEPT_MS = 60_000;

/** When a new ticket stops waiting for the shop: placed (or put back by an undo) plus the shop's time to accept. */
export const acceptDeadline = (t: { ts: { placed: number }; reopenedAt?: number }, acceptSlaSec: number | undefined): number =>
  Math.max(t.ts.placed, t.reopenedAt ?? 0) + (acceptSlaSec || 180) * 1000;

/** True when the action may start from `from` and every step of it is a legal transition. */
export function canApplyVendorAction(from: SubOrderStatus, action: keyof typeof VENDOR_ACTION_STEPS): boolean {
  if (!VENDOR_ACTION_FROM[action].includes(from)) return false;
  let cur = from;
  for (const next of VENDOR_ACTION_STEPS[action]) {
    if (!canTransitionSubOrder(cur, next)) return false;
    cur = next;
  }
  return true;
}

/** Sub-order outcomes that owe the diner their money back when paid online. */
export const REFUNDABLE_STATUSES: ReadonlySet<SubOrderStatus> = new Set(['REJECTED', 'TIMED_OUT', 'CANCELLED']);
