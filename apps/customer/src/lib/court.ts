import { useMemo } from 'react';
import { type MenuCategory, type MenuItem, type Vendor } from '@foodcourt/shared';
import { tonesFor, type Tone } from '../features/menu/tones';
import { byPopularity } from '../features/menu/meals';
import { cleanLabel } from './format';
import { shopState, type ShopState } from './shop';
import { jsonEqual, useLocal } from './store';

export interface CourtSection extends MenuCategory {
  vendor: Vendor;
  tone: Tone;
}
export interface CourtDish {
  id: string;
  item: MenuItem;
  section: CourtSection;
}
export interface CourtShop {
  vendor: Vendor;
  state: ShopState;
  sections: CourtSection[];
  popular: Record<string, number> | undefined;
  soldOut: Record<string, boolean>;
}

const NONE: Record<string, boolean> = {};

/** Every shop with its menu, open ones first: what Home and the desktop frame are drawn from. */
export function useCourt(vegOnly = false): CourtShop[] {
  const vendors = useLocal((s) => s.vendors, jsonEqual);
  const menus = useLocal((s) => s.menus);
  const popular = useLocal((s) => s.popular, jsonEqual);
  const availability = useLocal((s) => s.availability, jsonEqual);
  const maintenance = useLocal((s) => s.config.flags.maintenance);
  return useMemo(() => {
    const shops = vendors.map((vendor): CourtShop => {
      const cats = menus[vendor.id]?.categories ?? [];
      const tones = tonesFor(cats.map((c) => cleanLabel(c.name)));
      return {
        vendor,
        state: shopState(vendor, maintenance),
        sections: cats
          .map((c, i) => ({ ...c, vendor, tone: tones[i]!, items: vegOnly ? c.items.filter((x) => x.veg) : c.items }))
          .filter((c) => c.items.length > 0),
        popular: popular?.[vendor.id],
        soldOut: availability[vendor.id]?.unavailable ?? NONE,
      };
    });
    const rank = (s: CourtShop) => (s.state === 'open' ? 0 : 1);
    return shops.sort((a, b) => rank(a) - rank(b));
  }, [vendors, menus, popular, availability, maintenance, vegOnly]);
}

/** Takes one from each list in turn, so no shop fills the page while another is never seen. */
export function takeTurns<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]!);
  return out;
}

/** A shop's dishes from the given sections, most ordered first, each once, without what is sold out. */
export function bestDishes(shop: CourtShop, sections: CourtSection[]): CourtDish[] {
  const seen = new Set<string>();
  const all: CourtDish[] = [];
  for (const section of sections)
    for (const item of section.items)
      if (!seen.has(item.id) && !shop.soldOut[item.id]) {
        seen.add(item.id);
        all.push({ id: item.id, item, section });
      }
  return byPopularity(all, shop.popular);
}
