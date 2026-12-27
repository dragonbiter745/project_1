import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import { forgetCatalogMemory } from '../src/catalog';
import { rebuildAll, scoresOf } from '../src/lib/catalog';
import { onPopularityChanged, onTicketCounted } from '../src/triggers/popularity';
import { resetDb, seed } from './helpers';

const created = (id: string, ticket: unknown) => (onTicketCounted as any).run({ params: { id }, data: { data: () => ticket } });
const mirrored = async (vendorId: string) => {
  const snap = await db.doc(`popularity/${vendorId}`).get();
  await (onPopularityChanged as any).run({ params: { vendorId }, data: { after: { exists: snap.exists, data: () => snap.data() } } });
};
const ticket = (items: Array<[string, number]>) => ({ vendorId: 'v-rm', items: items.map(([id, qty]) => ({ id, name: id, qty, pricePaise: 5000 })) });

beforeEach(async () => {
  await resetDb();
  await seed({ paymentsEnabled: true });
  forgetCatalogMemory();
});

describe('Most ordered', () => {
  it('adds each ticket\'s portions once, even when the trigger fires twice', async () => {
    await created('o1_v-rm', ticket([['rm-1', 2], ['rm-2', 1]]));
    await created('o1_v-rm', ticket([['rm-1', 2], ['rm-2', 1]])); // redelivered
    await created('o2_v-rm', ticket([['rm-1', 1]]));
    const counts = (await db.doc('popularity/v-rm').get()).data()!.counts;
    expect(counts).toEqual({ 'rm-1': 3, 'rm-2': 1 });
  });

  it('ignores tickets with no usable items', async () => {
    await created('o3_v-rm', { vendorId: 'v-rm', items: [{ id: 'rm-1', qty: 0 }, { id: '', qty: 2 }] });
    expect((await db.doc('popularity/v-rm').get()).exists).toBe(false);
  });

  it('a dish\'s score is its starting score plus what was ordered', () => {
    expect(scoresOf({ seed: { a: 5, b: 2 }, counts: { b: 4, c: 1, d: 0 } })).toEqual({ a: 5, b: 6, c: 1 });
    expect(scoresOf({})).toEqual({});
  });

  it('only the order of rank reaches the public status, never how many were sold', async () => {
    await db.doc('popularity/v-sv').set({ seed: { 'sv-1': 3 } });
    await rebuildAll();
    expect((await db.doc('publicCatalog/status').get()).data()!.popular).toEqual({ 'v-sv': { 'sv-1': 1 } });
    await created('o4_v-rm', ticket([['rm-2', 7], ['rm-1', 3]]));
    await mirrored('v-rm');
    expect((await db.doc('publicCatalog/status').get()).data()!.popular['v-rm']).toEqual({ 'rm-2': 2, 'rm-1': 1 });
  });
});
