import { useLocal } from './store';

/**
 * What a dish costs on the app: the shop's price plus Qrave's fee for one dish (config.platformFeePaise).
 * The menu shows this price, so the cart lines add up to what is paid; the server adds the same fee per dish.
 */
export function useAppPrice(): (pricePaise: number) => number {
  const fee = useLocal((s) => s.config.platformFeePaise || 0);
  return (pricePaise) => pricePaise + fee;
}

/** The fee for one dish, for breakdown lines. */
export function useDishFee(): number {
  return useLocal((s) => s.config.platformFeePaise || 0);
}

/** The fee one dish carried on a placed order (its own recorded fee, not today's setting), so receipt lines add up. */
export function perDishFee(order: { items: Array<{ qty: number }>; totals: { platformFeePaise: number } } | null | undefined): number {
  if (!order) return 0;
  const dishes = order.items.reduce((n, i) => n + i.qty, 0);
  return dishes > 0 ? Math.round((order.totals.platformFeePaise || 0) / dishes) : 0;
}
