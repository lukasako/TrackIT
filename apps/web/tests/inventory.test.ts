import test from 'node:test';
import assert from 'node:assert/strict';
import { assetInput, type EditorValues } from '../src/features/assets/api.ts';
const values: EditorValues = { name: ' Equipo ', model: ' Modelo ', category: 'Portátiles', categoryId: 'category-id', serialNumber: ' ', ram: '', storage: '', notes: ' Observación ', condition: 'GOOD', status: 'INACTIVE', location: ' Sede ', renewalDate: '2027-01-20', locationId: 'location-id', locationMode: 'existing', country: ' Argentina ', province: ' CABA ', city: ' CABA ', address: ' Calle 1 ', postalCode: '', latitude: '', longitude: '', locationType: 'OFFICE' };
test('editing an asset preserves its registered location and renewal without fabricating address data', () => {
 const result = assetInput(values);
 assert.equal(result.locationId, 'location-id'); assert.equal(result.location, null);
 assert.equal(result.renewalDate, '2027-01-20'); assert.equal(result.status, 'INACTIVE'); assert.equal(result.condition, 'GOOD');
 assert.equal(result.categoryId, 'category-id'); assert.equal(result.serialNumber, null);
});
test('new locations carry explicit address data without invented coordinates or competing references', () => {
 const result = assetInput({ ...values, locationMode: 'new', renewalDate: '' });
 assert.equal(result.locationId, null); assert.equal(result.location?.name, 'Sede');
 assert.equal(result.location?.address, 'Calle 1'); assert.equal(result.location?.latitude, null); assert.equal(result.location?.longitude, null);
 assert.equal(result.renewalDate, null);
});
