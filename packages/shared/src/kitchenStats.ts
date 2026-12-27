import type { SubOrder, SubOrderStatus } from './types';
import { getIstDateKey } from './tokens';

const FINISHED: ReadonlySet<SubOrderStatus> = new Set(['COLLECTED', 'REJECTED', 'TIMED_OUT', 'CANCELLED']);
const FAILED: ReadonlySet<SubOrderStatus> = new Set(['REJECTED', 'TIMED_OUT', 'CANCELLED']);

/** An order counts once it is placed and until it fails. Every page that says "orders" uses this one meaning. */
export const countsAsOrder = (s: Pick<SubOrder, 'status'>): boolean => !FAILED.has(s.status);

export interface Money {
  orders: number;
  paise: number;
}

export interface TodayStats {
  /** Placed today and not refused, missed or cancelled: cooking, ready and collected together. */
  orders: number;
  collected: number;
  /** Worth of the orders above. */
  salesPaise: number;
  medianReadyMin: number | null;
  /** Refused by the shop or not answered in time. */
  rejected: number;
  cancelled: number;
  /** Food made and paid for that nobody came to take. */
  notCollected: number;
  finished: SubOrder[];
  appOrders: number;
  appSalesPaise: number;
  counterOrders: number;
  counterSalesPaise: number;
  /** The same sales by how they were paid, for closing the till. */
  cash: Money;
  upi: Money;
  online: Money;
  /** Counter orders undone after the customer paid: that money was handed back from the drawer. */
  givenBack: Money;
}

const add = (rows: SubOrder[]): Money => ({ orders: rows.length, paise: rows.reduce((n, s) => n + s.subtotalPaise, 0) });

// Accept-to-ready is the kitchen's own speed (the pitch's core metric, PRD §9).
export function todayStats(subs: SubOrder[], now: number): TodayStats {
  const today = getIstDateKey(new Date(now));
  const mine = subs.filter((s) => getIstDateKey(new Date(s.ts.placed)) === today);
  const good = mine.filter(countsAsOrder);
  const app = add(good.filter((s) => s.source !== 'counter'));
  const till = good.filter((s) => s.source === 'counter');
  const counter = add(till);
  const durations = mine
    .filter((s) => s.ts.accepted && s.ts.ready)
    .map((s) => (s.ts.ready! - s.ts.accepted!) / 60_000)
    .sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const median = durations.length === 0 ? null : durations.length % 2 ? durations[mid]! : (durations[mid - 1]! + durations[mid]!) / 2;

  return {
    orders: good.length,
    collected: mine.filter((s) => s.status === 'COLLECTED').length,
    salesPaise: app.paise + counter.paise,
    medianReadyMin: median,
    rejected: mine.filter((s) => s.status === 'REJECTED' || s.status === 'TIMED_OUT').length,
    cancelled: mine.filter((s) => s.status === 'CANCELLED').length,
    notCollected: mine.filter((s) => s.notCollected).length,
    finished: mine.filter((s) => FINISHED.has(s.status)).sort((a, b) => b.ts.placed - a.ts.placed),
    appOrders: app.orders,
    appSalesPaise: app.paise,
    counterOrders: counter.orders,
    counterSalesPaise: counter.paise,
    cash: add(till.filter((s) => s.paymentMethod !== 'upi_direct')),
    upi: add(till.filter((s) => s.paymentMethod === 'upi_direct')),
    online: app,
    givenBack: add(mine.filter((s) => s.source === 'counter' && FAILED.has(s.status))),
  };
}
