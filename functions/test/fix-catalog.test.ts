// Security fix: the public catalogue carries only display fields of a shop, and only item ids marked
// sold out (audit run-2: catalog/vendor-doc-denylist-publishes-commission-terms,
// availability-unavailable-untyped-values-shared-status-doc).
import { describe, expect, it } from 'vitest';
import { availabilityOf, staticVendor } from '../src/lib/catalog';

describe('public catalogue', () => {
  it('publishes only display fields of a shop', () => {
    const v = staticVendor('v-rm', { name: 'Roll Me', code: 'RM', status: 'active', defaultPrepMin: 10, fulfilmentMode: 'pickup', acceptSlaSec: 180, hours: { open: '09:00', close: '21:00' }, feePct: 7, perOrderFeePaise: 500, razorpayAccountId: 'acc_x', acceptingOrders: true, pausedUntil: null, updatedAt: 1, secretNote: 'x' });
    expect(Object.keys(v).sort()).toEqual(['acceptSlaSec', 'code', 'defaultPrepMin', 'fulfilmentMode', 'hours', 'id', 'name', 'status']);
  });

  it('keeps only item ids set to true, at most 500', () => {
    const many = Object.fromEntries(Array.from({ length: 700 }, (_, i) => [`i${i}`, true]));
    const out = availabilityOf('v-rm', { unavailable: { 'rm-1': true, 'rm-2': false, big: 'A'.repeat(10_000), ['K'.repeat(100)]: true, 'a/b': true, ...many }, updatedAt: 3 });
    expect(out.unavailable['rm-1']).toBe(true);
    expect(out.unavailable['rm-2']).toBeUndefined();
    expect(out.unavailable.big).toBeUndefined();
    expect(out.unavailable['a/b']).toBeUndefined();
    expect(Object.keys(out.unavailable).length).toBe(500);
    expect(availabilityOf('v', { unavailable: 'junk' }).unavailable).toEqual({});
  });
});
