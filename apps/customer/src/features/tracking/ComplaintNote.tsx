import type { Order } from '@foodcourt/shared';

/** The problem this diner reported on a ticket: its number, and the team's reply once there is one. */
export function ComplaintNote({ order, ticketId }: { order: Pick<Order, 'complaints'> | null | undefined; ticketId: string }) {
  const c = order?.complaints?.[ticketId];
  if (!c) return null;
  return (
    <div role="status" className="mt-3 rounded-field bg-accent-tint px-3 py-2.5 text-left text-sm text-ink">
      <p className="font-semibold">
        Your report {c.number} · {c.status === 'answered' ? 'answered' : 'waiting for a reply'}
      </p>
      {c.status === 'answered' && c.reply && <p className="mt-1 text-ink-2 [overflow-wrap:anywhere]">{c.reply}</p>}
    </div>
  );
}
