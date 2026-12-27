import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** "Veg only", chosen once and kept on this phone for Home, every shop, sections and search. */
interface VegState {
  on: boolean;
  /** The diner touched the switch here, so the account's saved preference no longer overrides it. */
  chosen: boolean;
  set: (on: boolean) => void;
  fromAccount: (on: boolean) => void;
}
export const useVeg = create<VegState>()(
  persist(
    (set) => ({
      on: false,
      chosen: false,
      set: (on) => set({ on, chosen: true }),
      fromAccount: (on) => set((s) => (s.chosen || s.on === on ? s : { on })),
    }),
    { name: 'qrave.veg', version: 1, partialize: (s) => ({ on: s.on, chosen: s.chosen }) }
  )
);
