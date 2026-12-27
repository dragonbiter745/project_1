import { t } from '../../lib/i18n';
import type { CartItem, MenuItem } from '@foodcourt/shared';

type Kind = 'drink' | 'sweet' | 'side' | 'main';

interface Category {
  id: string;
  name: string;
  items: MenuItem[];
}

export interface Pairing {
  item: MenuItem;
  vendorId: string;
  /** Why it is shown, in a few words ("Add a drink"). */
  reason: string;
}

const DRINK = /bever|juice|lassi|boba|shake|soda|\btea\b|chai|coffee|drink|mojito|milk|cola|water|smoothie|falooda|faluda|buttermilk|badam/i;
const SWEET = /sweet|dessert|ice ?cream|waffle|gulab|halwa|payasam|kulfi|brownie|cake|jamun|jalebi|rasmalai|pastry|kesari/i;
const SIDE = /raita|salad|papad|poori|puri|roti|chapati|fries|chips|starter|snack|samosa|bajji|bonda|pakora|pickle|soup|side/i;

/** Roughly what a dish is, from the shelf it sits on and its name. */
function kindOf(category: string, name: string): Kind {
  if (DRINK.test(category) || DRINK.test(name)) return 'drink';
  if (SWEET.test(category) || SWEET.test(name)) return 'sweet';
  if (SIDE.test(category)) return 'side';
  return 'main';
}

interface Input {
  cart: CartItem[];
  menus: Record<string, { categories: Category[] } | undefined>;
  /** Shops open for orders right now. */
  openVendors: Set<string>;
  unavailable: (vendorId: string, itemId: string) => boolean;
  /** Orders per dish for a shop, if known. */
  popular: (vendorId: string) => Record<string, number> | undefined;
  limit?: number;
}

/**
 * Dishes that go with what is in the cart, the way a grocery app suggests add-ons: a drink if there is none, a sweet to
 * finish, a side with a main, then whatever the shop sells most. Only shops already in the cart, only what can be ordered.
 */
export function pairingsFor({ cart, menus, openVendors, unavailable, popular, limit = 8 }: Input): Pairing[] {
  if (cart.length === 0) return [];
  const inCart = new Set(cart.map((c) => c.itemId));
  const vendorIds = [...new Set(cart.map((c) => c.vendorId))].filter((v) => openVendors.has(v));

  const have = new Set<Kind>();
  const haveCats = new Set<string>();
  for (const line of cart) {
    for (const cat of menus[line.vendorId]?.categories ?? []) {
      if (cat.items.some((i) => i.id === line.itemId)) {
        have.add(kindOf(cat.name, line.name));
        haveCats.add(cat.id);
      }
    }
  }
  const hasMain = have.has('main');

  const scored: Array<Pairing & { score: number }> = [];
  const seen = new Set<string>();
  for (const vendorId of vendorIds) {
    const cats = menus[vendorId]?.categories ?? [];
    const sales = popular(vendorId);
    const top = Math.max(1, ...cats.flatMap((c) => c.items).map((i) => sales?.[i.id] ?? 0));
    for (const cat of cats) {
      for (const item of cat.items) {
        if (inCart.has(item.id) || unavailable(vendorId, item.id) || seen.has(item.name)) continue;
        seen.add(item.name);
        const kind = kindOf(cat.name, item.name);
        let score = ((sales?.[item.id] ?? 0) / top) * 3;
        let reason = t('Popular here');
        if (kind === 'drink' && !have.has('drink')) {
          score += 8;
          reason = t('Add a drink');
        } else if (kind === 'sweet' && !have.has('sweet') && hasMain) {
          score += 5;
          reason = t('Something sweet');
        } else if (kind === 'side' && !have.has('side') && hasMain) {
          score += 4;
          reason = t('Goes well with it');
        } else if (kind === 'main' && haveCats.has(cat.id)) {
          score -= 1;
        } else if (kind === 'main') {
          score += 1;
          reason = t('You may also like');
        }
        scored.push({ item, vendorId, reason, score });
      }
    }
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item, vendorId, reason }) => ({ item, vendorId, reason }));
}
