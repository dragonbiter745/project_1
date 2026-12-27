import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, MenuItem } from '@foodcourt/shared';

type AddableItem = Pick<MenuItem, 'id' | 'name' | 'pricePaise' | 'veg'>;

interface CartState {
  /** By line id. A dish with a different note is its own line, so one can be made with onion and one without. */
  items: Record<string, CartItem>;
  /** The order on the tracking screen. */
  activeOrderId: string | null;
  /** Every order still being waited for on this phone, newest first; each one can raise the ready alert. */
  openOrderIds: string[];
  add: (item: AddableItem, vendorId: string, note?: string, qty?: number) => void;
  /** One more or one fewer on a line of the cart. */
  step: (lineId: string, by: 1 | -1) => void;
  /** One fewer of a dish from the menu: the plain one first, then the one added last. */
  decrement: (itemId: string) => void;
  setNote: (lineId: string, note: string) => void;
  /** Splits one portion off a line, so it can carry its own note. Returns the new line's id. */
  split: (lineId: string) => string | null;
  remove: (lineIds: string[]) => void;
  restore: (items: CartItem[]) => void;
  addMany: (lines: CartItem[]) => void;
  clear: () => void;
  setActiveOrder: (orderId: string | null) => void;
  closeOrder: (orderId: string) => void;
}

const MAX_OPEN_ORDERS = 5;
const clean = (note?: string): string => (note ?? '').trim();

/** A free line id for a dish: the dish's own id first, then id~2, id~3… */
function freeId(items: Record<string, CartItem>, itemId: string): string {
  if (!items[itemId]) return itemId;
  let n = 2;
  while (items[`${itemId}~${n}`]) n++;
  return `${itemId}~${n}`;
}

function put(items: Record<string, CartItem>, line: Omit<CartItem, 'id'>): Record<string, CartItem> {
  const note = clean(line.note);
  const same = Object.values(items).find((i) => i.itemId === line.itemId && clean(i.note) === note);
  if (same) return { ...items, [same.id]: { ...same, qty: same.qty + line.qty } };
  const id = freeId(items, line.itemId);
  const { note: _drop, ...rest } = line;
  return { ...items, [id]: { ...rest, id, ...(note ? { note } : {}) } };
}

function less(items: Record<string, CartItem>, id: string): Record<string, CartItem> {
  const line = items[id];
  if (!line) return items;
  const next = { ...items };
  if (line.qty <= 1) delete next[id];
  else next[id] = { ...line, qty: line.qty - 1 };
  return next;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: {},
      activeOrderId: null,
      openOrderIds: [],
      add: (item, vendorId, note, qty = 1) => set((s) => ({ items: put(s.items, { itemId: item.id, vendorId, name: item.name, pricePaise: item.pricePaise, veg: item.veg, qty, note }) })),
      step: (lineId, by) =>
        set((s) => {
          const line = s.items[lineId];
          if (!line) return s;
          return { items: by < 0 ? less(s.items, lineId) : { ...s.items, [lineId]: { ...line, qty: line.qty + 1 } } };
        }),
      decrement: (itemId) =>
        set((s) => {
          const mine = Object.values(s.items).filter((i) => i.itemId === itemId);
          const line = mine.find((i) => !clean(i.note)) ?? mine.at(-1);
          return line ? { items: less(s.items, line.id) } : s;
        }),
      setNote: (lineId, note) =>
        set((s) => {
          const line = s.items[lineId];
          return line ? { items: { ...s.items, [lineId]: { ...line, note } } } : s;
        }),
      split: (lineId) => {
        const { items } = get();
        const line = items[lineId];
        if (!line || line.qty < 2) return null;
        const id = freeId(items, line.itemId);
        set({ items: { ...less(items, lineId), [id]: { ...line, id, qty: 1, note: '' } } });
        return id;
      },
      remove: (lineIds) => set((s) => ({ items: Object.fromEntries(Object.entries(s.items).filter(([id]) => !lineIds.includes(id))) })),
      restore: (restored) => set((s) => ({ items: { ...s.items, ...Object.fromEntries(restored.map((i) => [i.id, i])) } })),
      addMany: (lines) => set((s) => ({ items: lines.reduce((items, { id: _id, ...line }) => put(items, line), s.items) })),
      clear: () => set({ items: {} }),
      setActiveOrder: (activeOrderId) =>
        set((s) => ({
          activeOrderId,
          openOrderIds: activeOrderId ? [activeOrderId, ...s.openOrderIds.filter((id) => id !== activeOrderId)].slice(0, MAX_OPEN_ORDERS) : s.openOrderIds,
        })),
      closeOrder: (orderId) => set((s) => (s.openOrderIds.includes(orderId) ? { openOrderIds: s.openOrderIds.filter((id) => id !== orderId) } : s)),
    }),
    {
      name: 'fc_cart_v1',
      version: 1,
      partialize: (s) => ({ items: s.items, activeOrderId: s.activeOrderId, openOrderIds: s.openOrderIds }),
      // Phones that saved a cart before openOrderIds existed keep waiting for the order they were tracking.
      merge: (saved, current) => {
        const p = (saved ?? {}) as Partial<CartState>;
        return { ...current, ...p, openOrderIds: p.openOrderIds ?? (p.activeOrderId ? [p.activeOrderId] : []) };
      },
    }
  )
);

export const selectCartCount = (s: Pick<CartState, 'items'>): number => Object.values(s.items).reduce((n, i) => n + i.qty, 0);

/** How many of a dish are in the cart, over all its lines. */
export const qtyOf =
  (itemId: string | undefined) =>
  (s: Pick<CartState, 'items'>): number =>
    itemId ? Object.values(s.items).reduce((n, i) => (i.itemId === itemId ? n + i.qty : n), 0) : 0;
