import { create } from 'zustand';
import type { MenuItem } from '@foodcourt/shared';
import type { Tone } from './tones';

export interface DishTarget {
  item: MenuItem;
  vendorId: string;
  section: string;
  tone: Tone;
  blocked: boolean;
}

/** Which dish the dish sheet shows. Kept apart from the sheet so opening one never loads the sheet's code up front. */
export const useDish = create<{ target: DishTarget | null; open: boolean }>(() => ({ target: null, open: false }));
export const openDish = (target: DishTarget) => useDish.setState({ target, open: true });
export const closeDish = () => useDish.setState({ open: false });
