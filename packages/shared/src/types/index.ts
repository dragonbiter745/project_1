import type { MealKey } from '../meals';
// Status & lifecycle types
export type OrderStatus =
  | 'CREATED'
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'FAILED'
  | 'EXPIRED'
  | 'COMPLETED'
  | 'PARTIALLY_REFUNDED'
  /** Paid, but every shop's part failed and was refunded: nothing was served. */
  | 'REFUNDED'
  | 'CANCELLED';

export type SubOrderStatus =
  | 'NEW'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'COLLECTED'
  | 'REJECTED'
  | 'TIMED_OUT'
  | 'CANCELLED';

export type PaymentStatus =
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED'
  | 'USER_DROPPED'
  | 'REFUNDED'
  /** The amount Razorpay captured is not the order total: never fulfilled, refunded in full. */
  | 'FLAGGED';

export type UserRole = 'master' | 'vendorFinance' | 'vendorAdmin' | 'vendorStaff' | 'customer';

// Venue & Vendor
export interface Venue {
  id: string;
  name: string;
  timezone: string;
  taxConfig: {
    gstPct: number;
    taxInclusive: boolean;
  };
  sessionTtlMin: number;
}

export type PausedBy = 'kitchen' | 'owner' | 'manager' | 'auto';

export interface ShopHours {
  open: string;
  close: string;
  /** Days that differ, by weekday (0 = Sunday): other hours, or null when the shop is closed that day. */
  week?: Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', { open: string; close: string } | null>>;
  /** Dates (YYYY-MM-DD) the shop is closed. */
  holidays?: string[];
}

export interface Vendor {
  id: string;
  name: string;
  code: string; // e.g. "RM", "SV"
  logoUrl?: string;
  status: 'active' | 'suspended';
  acceptingOrders: boolean;
  pausedUntil?: string | null;
  /** Who paused it, and why: shown on the kitchen and shop screens. Cleared when it resumes. */
  pausedBy?: PausedBy | null;
  pauseReason?: string | null;
  /** Where to collect, in the diner's words: "Counter 4, next to the juice bar". */
  counterNote?: string | null;
  /** Food licence number, shown to diners and printed on the bill. */
  fssai?: string | null;
  /** Printed on the bill when the shop is registered. */
  gstin?: string | null;
  /** The shop has staff PINs: giving money back asks for one. */
  staffPins?: boolean;
  /** Removed from the court but kept, because orders and money refer to it. The manager can restore it. */
  archivedAt?: number | null;
  /** Closed by the court manager: only the manager can reopen it (enforced by the Firestore rules). */
  managerHold?: boolean;
  defaultPrepMin: number;
  fulfilmentMode: 'pickup' | 'table_service';
  acceptSlaSec: number;
  razorpayAccountId?: string;
  feePct: number;
  perOrderFeePaise: number;
  hours: ShopHours;
  /** Today's special: one dish the shop pushes on the diner's Home. Set from shop admin. */
  special?: { itemId: string; note?: string; setAt: number; /** Epoch ms after which it no longer shows. */ until?: number };
}

/** One person working at a shop, as the owner's page shows them (the PIN itself is never sent back). */
export interface StaffMember {
  id: string;
  name: string;
  /** May approve cash going back to a customer. */
  canApprove: boolean;
}

/** The common allergens a shop can mark on a dish. */
export const ALLERGENS = { nuts: 'Nuts', peanuts: 'Peanuts', milk: 'Milk', gluten: 'Wheat / gluten', egg: 'Egg', soy: 'Soy', sesame: 'Sesame', fish: 'Fish', shellfish: 'Prawns / shellfish', mustard: 'Mustard' } as const;
export type AllergenKey = keyof typeof ALLERGENS;

/** Bank and legal details of a shop. Kept apart from the shop's own record so kitchens and diners never receive it. */
export interface ShopPrivate {
  ownerName?: string;
  ownerPhone?: string;
  legalName?: string;
  address?: string;
  bankHolder?: string;
  bankAccount?: string;
  ifsc?: string;
  upiId?: string;
  updatedAt?: number;
  updatedBy?: string;
}

/**
 * What one court-manager login may do. owner: everything, including the founders' books and other logins.
 * manager: runs the court (shops, orders, coupons, messages). finance: money pages and payouts.
 * viewer: looks, changes nothing. A login made before levels existed has none and counts as owner.
 */
export const MASTER_LEVELS = ['owner', 'manager', 'finance', 'viewer'] as const;
export type MasterLevel = (typeof MASTER_LEVELS)[number];
export const MASTER_LEVEL_LABEL: Record<MasterLevel, string> = { owner: 'Founder', manager: 'Court manager', finance: 'Finance', viewer: 'View only' };

export interface TeamMember {
  uid: string;
  email: string;
  level: MasterLevel;
  status: 'invited' | 'active' | 'disabled';
  lastSignInAt?: number;
}

/** An urgent message every open Qrave screen shows, signed in or not (food safety, closures). */
export interface CourtNotice {
  id: string;
  title: string;
  body: string;
  at: number;
  until: number;
}

// Menu structures
export interface MenuItem {
  id: string;
  name: string;
  pricePaise: number; // Integer paise
  veg: boolean;
  desc?: string;
  imageUrl?: string;
  tags?: string[];
  prepMin?: number;
  /** What the shop says is in it. An empty list means "none of these"; missing means the shop has not said. */
  allergens?: AllergenKey[];
  sort: number;
}

export interface MenuCategory {
  id: string;
  name: string;
  sort: number;
  items: MenuItem[];
  /** Meal tabs this section shows under on the diner's menu; unset means placed by its name (see meals.ts). */
  meals?: MealKey[];
}

export interface VendorMenu {
  vendorId: string;
  version: number;
  categories: MenuCategory[];
  updatedAt: number;
}

export interface VendorAvailability {
  vendorId: string;
  unavailable: Record<string, boolean>; // itemId -> true if out of stock
  /** Of those, the ones that come back by themselves tomorrow morning. */
  today?: Record<string, boolean>;
  updatedAt: number;
}

// Session
export interface Session {
  id: string;
  uid: string;
  tableId: string;
  tableLabel: string;
  dateKey: string; // YYYY-MM-DD
  dailyNo: number; // Daily customer sequence
  displayName: string; // "Zesty Mango"
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  linkedUserId?: string;
}

// Cart & Orders
export interface CartItem {
  id: string; // Unique instance id in cart
  itemId: string;
  vendorId: string;
  name: string;
  pricePaise: number;
  veg: boolean;
  qty: number;
  note?: string;
}

export interface OrderItemRecord {
  itemId: string;
  vendorId: string;
  /** The menu category the dish was in when ordered (for analytics and category coupons). */
  categoryId?: string;
  name: string;
  pricePaise: number;
  veg: boolean;
  qty: number;
  note?: string;
}

export interface OrderTotals {
  subtotalPaise: number;
  taxPaise: number;
  platformFeePaise: number;
  /** Coupon discount, paid by the court; already taken off totalPaise. */
  discountPaise?: number;
  totalPaise: number;
}

export interface OrderCoupon {
  code: string;
  title: string;
  discountPaise: number;
  /** A one-way code for the account's email, so a deleted and re-made account is still the same person. */
  person?: string;
  /** The use was handed back because every shop's part was refunded. */
  released?: boolean;
}

/** What a diner sees about a problem they reported. */
export interface OrderComplaint {
  /** Quoted to the diner and shown to the manager, like C-7K2MQP. */
  number: string;
  status: 'open' | 'answered';
  reply?: string | null;
  at: number;
  repliedAt?: number | null;
}

export interface Order {
  id: string;
  sessionId: string;
  uid: string;
  tableId: string;
  tableLabel: string;
  dateKey: string;
  items: OrderItemRecord[];
  totals: OrderTotals;
  payment: {
    rzpOrderId?: string;
    rzpPaymentId?: string;
    method?: string;
    status: PaymentStatus;
    paidAt?: number;
    /** ONLINE goes through Razorpay; COUNTER is paid at collection. */
    mode?: 'ONLINE' | 'COUNTER';
  };
  status: OrderStatus;
  checkoutKey: string;
  createdAt: number;
  updatedAt?: number;
  /** Unpaid online orders expire at this time. */
  expiresAt?: number;
  /** Each shop's commission terms when the order was placed (older orders fall back to the shop's current terms). */
  commissionTerms?: Record<string, { feePct: number; perOrderFeePaise: number }>;
  /** When the sweeper expired it; a payment can still land for a while after, so it keeps being checked. */
  expiredAt?: number;
  /**
   * Money Razorpay captured for an order that could not be fulfilled (the order had expired, or the
   * amount was wrong). It is sent straight back in full.
   */
  lateRefund?: {
    status: 'PENDING' | 'PROCESSED' | 'FAILED';
    reason: 'late' | 'amount-mismatch';
    amountPaise: number;
    paymentId: string;
    refundId: string;
    gatewayRefundId?: string;
    createdAt: number;
    updatedAt?: number;
  };
  coupon?: OrderCoupon;
  /** Problems the diner reported, by ticket id (or 'order' for the whole order). Written by the server only. */
  complaints?: Record<string, OrderComplaint>;
  source?: 'app' | 'counter';
  paymentMethod?: 'cash' | 'upi_direct';
  createdBy?: string;
  vendorId?: string;
}

export interface SubOrderTimeline {
  placed: number;
  accepted?: number;
  preparing?: number;
  ready?: number;
  collected?: number;
  rejected?: number;
  timedOut?: number;
  cancelled?: number;
}

export interface SubOrder {
  id: string;
  orderId: string;
  /** The diner's auth uid, so they can read their own tickets. */
  uid?: string;
  sessionId?: string;
  tableId?: string;
  dateKey?: string;
  vendorId: string;
  vendorName?: string;
  token: string; // e.g. "RM-042"
  /** Four digits only the diner and the kitchen see; the same on every shop's ticket of one order. */
  pickupCode?: string;
  tableLabel: string;
  customerDisplay: string; // "Zesty Mango · #042"
  items: Array<{
    id: string;
    name: string;
    qty: number;
    pricePaise: number;
    note?: string;
  }>;
  subtotalPaise: number;
  /** How the diner paid: ONLINE money reaches the court, COUNTER money stays with the shop. */
  paymentMode?: 'ONLINE' | 'COUNTER';
  /** Court commission on this ticket, fixed at creation from the shop's rate. */
  commissionPaise?: number;
  status: SubOrderStatus;
  ts: SubOrderTimeline;
  /** Accept was undone: the time to accept starts again from here. */
  reopenedAt?: number;
  /** The diner was told the shop has not answered yet. */
  slowNoticeAt?: number;
  /** Closed, but nobody came for the food. The status is COLLECTED so the money still adds up. */
  notCollected?: boolean;
  /** Closed by the nightly job because nobody pressed Collected. */
  autoClosed?: boolean;
  /** Extra minutes the kitchen asked for. */
  extraMin?: number;
  /** Which staff member gave the money back, from their PIN. */
  cancelledBy?: string;
  rejectReason?: string;
  cancelReason?: string;
  prepTimeOverrideMin?: number;
  refund?: {
    /** REQUIRED: owed, written with the status change that failed the ticket; not yet claimed or sent. */
    status: 'REQUIRED' | 'PENDING' | 'PROCESSED' | 'FAILED' | 'NOT_REQUIRED';
    amountPaise: number;
    refundId?: string;
    gatewayRefundId?: string;
    /** Manager retries of a failed refund; each gets a new refundId. */
    attempt?: number;
    failReason?: string;
    updatedAt?: number;
    /** 'shop': a bad-food refund the shop gave after the food was collected; it comes off the shop's payout. */
    paidBy?: 'shop';
  };
  /** What this shop gave back in a bad-food refund, fixed when the refund is claimed. */
  shopRefundPaise?: number;
  source?: 'app' | 'counter';
  paymentMethod?: 'cash' | 'upi_direct';
  createdBy?: string;
}

// User & Loyalty
export interface UserProfile {
  uid: string;
  phone?: string;
  name?: string;
  pointsBalance: number;
  lifetimeSpendPaise: number;
  tier?: 'bronze' | 'silver' | 'gold';
  createdAt: number;
  /** True once the diner signs in with Google; guests (anonymous uids) never have it. */
  member?: boolean;
  email?: string | null;
  photoURL?: string | null;
  studentId?: string;
  prefs?: UserPrefs;
  /** Saved dishes as `${vendorId}:${itemId}`. */
  favourites?: string[];
  lastLoginAt?: number;
  updatedAt?: number;
  /** Latest consent given; every change is also appended to consentLog (server-only). */
  consent?: UserConsent;
  /** Set on a guest uid whose orders were moved into a signed-in account. */
  mergedInto?: string;
}

/** Consent the diner gave, and when (DPDP Act s.6: the fiduciary must be able to prove it). */
export interface UserConsent {
  /** Agreed to the Terms and Privacy Policy. `adult` exists only on records made before 2026-11-04. */
  terms?: { version: string; at: number; adult?: true };
  /** Offers and announcements: separate, optional, off unless switched on. */
  offers?: { granted: boolean; version: string; at: number };
}

/** One append-only row in consentLog. Kept after account deletion as proof, with the uid only. */
export interface ConsentLogEntry {
  uid: string;
  purpose: 'terms' | 'offers';
  granted: boolean;
  version: string;
  at: number;
  /** How it was given, e.g. the sign-in provider or "settings". */
  source: string;
}

export interface UserPrefs {
  /** Open the menu with Veg only switched on. */
  vegOnly?: boolean;
  /** Consent to offers and announcements (push now, email later). */
  offers?: boolean;
  /** Push when food is ready or an order changes. */
  orderUpdates?: boolean;
}

export const MAX_FAVOURITES = 200;
export const favouriteKey = (vendorId: string, itemId: string) => `${vendorId}:${itemId}`;

export interface PointsLedgerEntry {
  id: string;
  uid: string;
  orderId?: string;
  subOrderId?: string;
  type: 'earn' | 'redeem' | 'adjust' | 'expire';
  points: number;
  createdAt: number;
  notes?: string;
}

// Global System Configuration
export interface GlobalConfig {
  pointsPerRupee: number; // default 0.1 = 1 point per 10 rupees
  pointsExpiryDays: number;
  gstPct: number;
  taxInclusive: boolean;
  platformFeePaise: number;
  /** The most one online order can come to; unset means the built-in limit. */
  maxOrderPaise?: number;
  /** Who last changed these settings (enforced by the rules). */
  updatedBy?: string;
  flags: {
    paymentsEnabled: boolean;
    loyaltyEnabled: boolean;
    maintenance: boolean;
    /** Refuse checkout for a shop whose kitchen screen has been silent for 4 minutes. Off until kitchens keep the screen open. */
    kitchenScreenRequired?: boolean;
  };
}
