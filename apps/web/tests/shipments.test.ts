import test from 'node:test';
import assert from 'node:assert/strict';
import { canReceive, nextStates, type ShipmentSummary } from '../src/features/shipments/api.ts';
import type { DeliveryMethod, ShipmentStatus } from '../src/features/shipments/types.ts';
test('logistics transitions never expose a synthetic delivery or partial delivery action', () => {
  const states: ShipmentStatus[] = ['PENDING', 'APPROVED', 'PREPARING', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'];
  for (const deliveryMethod of ['SHIPMENT', 'OFFICE_PICKUP'] as DeliveryMethod[]) for (const status of states) {
    const shipment = { deliveryMethod, status } as ShipmentSummary;
    assert.ok(!nextStates(shipment).includes('DELIVERED')); assert.ok(!nextStates(shipment).includes('PARTIALLY_DELIVERED'));
    if (['PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED', 'IN_TRANSIT'].includes(status)) assert.deepEqual(nextStates(shipment), []);
    if (['PENDING', 'APPROVED', 'DELIVERED', 'CANCELLED'].includes(status)) assert.equal(canReceive(shipment), false);
  }
});
test('office receipts begin at preparation while carrier receipts require transit', () => {
  assert.equal(canReceive({ deliveryMethod: 'OFFICE_PICKUP', status: 'PREPARING' } as ShipmentSummary), true);
  assert.equal(canReceive({ deliveryMethod: 'SHIPMENT', status: 'PREPARING' } as ShipmentSummary), false);
  assert.equal(canReceive({ deliveryMethod: 'SHIPMENT', status: 'IN_TRANSIT' } as ShipmentSummary), true);
  assert.equal(canReceive({ deliveryMethod: 'SHIPMENT', status: 'PARTIALLY_DELIVERED' } as ShipmentSummary), true);
});
