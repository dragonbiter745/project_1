import type { CourtNotice, GlobalConfig, InboxMessage, Order, PointsLedgerEntry, Session, SubOrder, UserProfile, Vendor, VendorAvailability, VendorMenu, Venue } from '@foodcourt/shared';

/** The shape every app reads, whether filled by Firestore (production) or the local demo store. */
export interface FoodCourtDataState {
  venue: Venue;
  vendors: Vendor[];
  menus: Record<string, VendorMenu>;
  availability: Record<string, VendorAvailability>;
  sessions: Record<string, Session>;
  orders: Record<string, Order>;
  subOrders: Record<string, SubOrder>;
  users: Record<string, UserProfile>;
  pointsLedger: Record<string, PointsLedgerEntry>;
  config: GlobalConfig;
  dailyCounter: Record<string, number>;
  vendorCounters: Record<string, number>;
  /** A signed-in diner's messages from the court. */
  inbox: Record<string, InboxMessage>;
  /** Per shop, how much each dish is ordered (catalogue status); the menu lists the highest first. */
  popular?: Record<string, Record<string, number>>;
  /** The court manager's urgent notice, shown to every diner until it ends or is taken back. */
  notice?: CourtNotice | null;
}

export const DEFAULT_CONFIG: GlobalConfig = {
  pointsPerRupee: 0.1,
  pointsExpiryDays: 90,
  gstPct: 5,
  taxInclusive: true,
  platformFeePaise: 0,
  flags: { paymentsEnabled: true, loyaltyEnabled: false, maintenance: false },
};

export function emptyState(): FoodCourtDataState {
  return {
    venue: { id: 'venue-reva', name: 'REVA Food Court', timezone: 'Asia/Kolkata', taxConfig: { gstPct: 5, taxInclusive: true }, sessionTtlMin: 180 },
    vendors: [],
    menus: {},
    availability: {},
    sessions: {},
    orders: {},
    subOrders: {},
    users: {},
    pointsLedger: {},
    config: structuredClone(DEFAULT_CONFIG),
    dailyCounter: {},
    vendorCounters: {},
    inbox: {},
  };
}
