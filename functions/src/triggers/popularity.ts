import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import type { SubOrder } from '@foodcourt/shared';
import { DATABASE, REGION } from '../config';
import { db } from '../db';
import { REMOVE, patchStatus, scoresOf } from '../lib/catalog';

/**
 * "Most ordered" on the diner's menu. Every shop ticket, paid online or rung up at the counter, adds its
 * portions to popularity/{vendorId}.counts; the totals travel to phones in the small catalogue status, so
 * the list reorders itself as orders come in without any phone reading the database.
 *
 * A trigger can fire more than once for the same ticket, so each ticket leaves a marker and is counted
 * only if that marker did not exist yet (the marker and the counts are written in one batch).
 */
const opts = { database: DATABASE, region: REGION, retry: false, maxInstances: 5 } as const;

export const onTicketCounted = onDocumentCreated({ ...opts, document: 'subOrders/{id}' }, async (event) => {
  const ticket = event.data?.data() as SubOrder | undefined;
  if (!ticket?.vendorId || !Array.isArray(ticket.items) || ticket.items.length === 0) return;
  const counts: Record<string, FieldValue> = {};
  for (const item of ticket.items) {
    if (typeof item.id === 'string' && item.id && Number.isInteger(item.qty) && item.qty > 0) counts[item.id] = FieldValue.increment(item.qty);
  }
  if (Object.keys(counts).length === 0) return;
  const ref = db.collection('popularity').doc(ticket.vendorId);
  const batch = db.batch();
  batch.create(ref.collection('tickets').doc(event.params.id), { at: Date.now() });
  batch.set(ref, { counts, updatedAt: Date.now() }, { merge: true });
  try {
    await batch.commit();
  } catch (err) {
    if ((err as { code?: number }).code === 6) return; // ALREADY_EXISTS: this ticket was counted on an earlier delivery
    logger.warn('Could not count a ticket for Most ordered', { id: event.params.id, err: (err as Error).message });
  }
});

export const onPopularityChanged = onDocumentWritten({ ...opts, document: 'popularity/{vendorId}' }, async (event) => {
  const after = event.data?.after;
  await patchStatus([[['popular', event.params.vendorId], after?.exists ? scoresOf(after.data() ?? {}) : REMOVE()]]);
});
