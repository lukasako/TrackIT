import test from 'node:test';
import assert from 'node:assert/strict';
import { resourceLink } from '../src/features/notifications/resourceLink.ts';
const id = '11111111-1111-4111-8111-111111111111';
test('notification navigation accepts known resources and identifiers without following arbitrary URLs', () => {
  assert.equal(resourceLink('REQUEST', id, 'EMPLOYEE'), `/solicitudes?requestId=${id}`);
  assert.equal(resourceLink('SHIPMENT', id, 'EMPLOYEE'), `/envios?shipmentId=${id}`);
  for (const value of ['https://example.invalid', '../users', 'javascript:alert(1)', '']) assert.equal(resourceLink('ASSET', value, 'ADMIN'), null);
  assert.equal(resourceLink('UNKNOWN', id, 'ADMIN'), null);
});
test('employee notices cannot open administrative asset category or lifecycle routes', () => {
  for (const type of ['ASSET', 'ASSET_CATEGORY', 'EMPLOYEE_LIFECYCLE']) assert.equal(resourceLink(type, id, 'EMPLOYEE'), null);
  assert.equal(resourceLink('ASSET', id, 'MANAGER'), `/activos?assetId=${id}`);
});
