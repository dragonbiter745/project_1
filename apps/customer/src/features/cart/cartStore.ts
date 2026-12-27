import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, MenuItem } from '@foodcourt/shared';

type AddableItem = Pick<MenuItem, 'id' | 'name' | 'pricePaise' | 'veg'>;

interface CartState {
  items: Record<string, CartItem>;
  /** The order on the tracking screen. */
  activeOrderId: string | null;
  /** Every order still being waited for on this phone, newest first; each one can raise the ready alert. */
  openOrderIds: string[];
  add: (item: AddableItem, vendorId: string) => void;
  decrement: (itemId: string) => void;
  setNote: (itemId: string, note: string) => void;
  restore: (items: CartItem[]) => void;
  addMany: (lines: CartItem[]) => void;
  clear: () => void;
  setActiveOrder: (orderId: string | null) => void;
  closeOrder: (orderId: string) => void;
}

const MAX_OPEN_ORDERS = 5;

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: {},
      activeOrderId: null,
      openOrderIds: [],
      add: (item, vendorId) =>
        set((s) => {
          const existing = s.items[item.id];
          const next: CartItem = existing
            ? { ...existing, qty: existing.qty + 1 }
            : {
                id: item.id,
                itemId: item.id,
                vendorId,
                name: item.name,
                pricePaise: item.pricePaise,
                veg: item.veg,
                qty: 1,
              };
          return { items: { ...s.items, [item.id]: next } };
        }),
      decrement: (itemId) =>
        set((s) => {
          const existing = s.items[itemId];
          if (!existing) return s;
          const items = { ...s.items };
          if (existing.qty <= 1) delete items[itemId];
          else items[itemId] = { ...existing, qty: existing.qty - 1 };
          return { items };
        }),
      setNote: (itemId, note) =>
        set((s) => {
          const existing = s.items[itemId];
          if (!existing) return s;
          return { items: { ...s.items, [itemId]: { ...existing, note } } };
        }),
      restore: (restored) =>
        set((s) => ({
          items: { ...s.items, ...Object.fromEntries(restored.map((i) => [i.itemId, i])) },
        })),
      addMany: (lines) =>
        set((s) => {
          const items = { ...s.items };
          for (const line of lines) {
            const existing = items[line.itemId];
            items[line.itemId] = existing ? { ...existing, qty: existing.qty + line.qty } : line;
          }
          return { items };
        }),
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

export const selectCartCount = (s: CartState): number =>
  Object.values(s.items).reduce((n, i) => n + i.qty, 0);
