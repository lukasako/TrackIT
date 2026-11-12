import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceInput, safeReferenceUrl } from '../src/features/references/api.ts';
test('document links accept only explicit HTTPS without embedded credentials or ambiguous URL syntax', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,test', 'file:///tmp/private', '//example.invalid/file', 'http://example.invalid/file', 'https://user:secret@example.invalid/file', 'https://example.invalid:0/file', 'https:\\example.invalid/file', 'https://example.invalid/\nfile', 'https://example.invalid:99999/file', 'not a URL']) assert.equal(safeReferenceUrl(value), null);
  assert.equal(safeReferenceUrl(' https://documents.example.invalid/file?a=1&b=2#page=3 '), 'https://documents.example.invalid/file?a=1&b=2#page=3');
  assert.equal(safeReferenceUrl(`https://example.invalid/${'a'.repeat(2048)}`), null);
});
test('reference inputs preserve multiline plain text and clear an empty comment on replacement', () => {
  assert.deepEqual(referenceInput({ name: ' Garantía ', url: ' https://documents.example.invalid/one ', type: 'WARRANTY', comments: ' Primera línea\nSegunda línea ' }), { name: 'Garantía', url: 'https://documents.example.invalid/one', type: 'WARRANTY', comments: 'Primera línea\nSegunda línea' });
  assert.equal(referenceInput({ name: 'Factura', url: 'https://documents.example.invalid/one', type: 'INVOICE', comments: '  ' }).comments, null);
});
