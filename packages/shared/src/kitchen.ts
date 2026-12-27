import type { SubOrder, Vendor } from './types';

// Words and times the kitchen, the shop owner, the manager and the diner must all see the same way.

/** Why a shop stops taking orders. The reason is shown to everyone who runs it, never to diners. */
export const PAUSE_REASONS = ['Too busy', 'Ran out of food', 'Staff break', 'Gas or power problem'] as const;

const PAUSED_BY = { kitchen: 'the kitchen', owner: 'the shop owner', manager: 'the court manager', auto: 'Qrave' } as const;

/** "Paused by the kitchen: Too busy", or a plain line when nobody recorded it. */
export function pauseText(v: Pick<Vendor, 'acceptingOrders' | 'managerHold' | 'pausedBy' | 'pauseReason'>): string | null {
  if (v.acceptingOrders) return null;
  const why = v.pauseReason ? `: ${v.pauseReason}` : '';
  if (v.managerHold) return `Closed by the court manager${why}`;
  return v.pausedBy ? `Paused by ${PAUSED_BY[v.pausedBy]}${why}` : 'Paused';
}

/**
 * When the diner was told the food would be ready: the shop's usual time, counted from the moment it accepted
 * (cooking starts then, not at payment), plus any minutes the kitchen added.
 */
export const readyBy = (t: Pick<SubOrder, 'ts' | 'prepTimeOverrideMin' | 'extraMin'>, usualMin: number | undefined): number =>
  (t.ts.accepted ?? t.ts.placed) + ((t.prepTimeOverrideMin ?? usualMin ?? 10) + (t.extraMin ?? 0)) * 60_000;
