import test from 'node:test';
import assert from 'node:assert/strict';
import { canReceive, nextStates, shipmentHistoryLabel, type ShipmentSummary } from '../src/features/shipments/api.ts';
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

test('shipment history describes each recorded transition without substituting the current state', () => {
  for (const [state, label] of [['PREPARING', 'En preparación'], ['IN_TRANSIT', 'En tránsito'], ['DELIVERED', 'Entregado'], ['CANCELLED', 'Cancelado']]) {
    assert.equal(shipmentHistoryLabel({ action: 'SHIPMENT_STATUS_CHANGED', oldValue: '{"status":"APPROVED"}', newValue: JSON.stringify({ status: state }) }), `Estado actualizado: Aprobado → ${label}`);
  }
  assert.equal(shipmentHistoryLabel({ action: 'SHIPMENT_RECEIVED', oldValue: null, newValue: '{"status":"PARTIALLY_DELIVERED","receivedCount":1}' }), 'Recepción registrada · 1 equipo recibido en total · Recepción parcial');
  assert.equal(shipmentHistoryLabel({ action: 'SHIPMENT_STATUS_CHANGED', oldValue: 'invalid', newValue: '{"status":"UNKNOWN"}' }), 'Estado actualizado');
});
