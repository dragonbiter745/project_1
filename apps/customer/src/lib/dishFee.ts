/** The fee one dish carried on a placed order (its own recorded fee, not today's setting), so receipt lines add up. */
export function perDishFee(order: { items: Array<{ qty: number }>; totals: { platformFeePaise: number } } | null | undefined): number {
  if (!order) return 0;
  const dishes = order.items.reduce((n, i) => n + i.qty, 0);
  return dishes > 0 ? Math.round((order.totals.platformFeePaise || 0) / dishes) : 0;
}
