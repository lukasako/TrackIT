import test from 'node:test';
import assert from 'node:assert/strict';
import { fileIssue, batchIdValid, validRows, type ImportPreview } from '../src/features/imports/api.ts';
test('file validation permits only nonempty bounded xlsx uploads and valid batch links', () => {
  assert.equal(fileIssue({ name: 'activos.XLSX', size: 5 * 1024 * 1024 }), '');
  for (const file of [null, { name: 'activos.xls', size: 1 }, { name: 'activos.xlsx', size: 0 }, { name: 'activos.xlsx', size: 5 * 1024 * 1024 + 1 }]) assert.notEqual(fileIssue(file), '');
  assert.equal(batchIdValid('b472db76-1299-4d34-ae36-5df6be855800'), true); assert.equal(batchIdValid('../users'), false);
});
test('only backend validated rows with complete resolved data can be selected', () => {
  const preview = { rows: [{ rowNumber: 2, data: {}, errors: [] }, { rowNumber: 3, data: null, errors: [] }, { rowNumber: 4, data: {}, errors: [{ code: 'SERIAL_EXISTS' }] }] } as unknown as ImportPreview;
  assert.deepEqual(validRows(preview), [2]);
});
