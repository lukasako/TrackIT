import test from 'node:test';
import assert from 'node:assert/strict';
import { canExport, exportFilename, reportQuery, reportTable, scopeLabel, statusOptions, type AssignmentReport } from '../src/features/reports/api.ts';
test('report filters preserve literal searches and distinguish operational and historical states', () => {
  const params = new URLSearchParams(reportQuery({ q: ' A&B + 50% ', status: 'RETURNED', from: '2026-01-01', to: '' }));
  assert.equal(params.get('q'), 'A&B + 50%'); assert.equal(params.get('status'), 'RETURNED'); assert.equal(params.has('to'), false);
  assert.equal('RETURNED' in statusOptions('ASSETS'), false); assert.equal('RETURNED' in statusOptions('ASSIGNMENTS'), true);
  assert.equal(scopeLabel('HR', 'REQUESTS'), 'Solo tus solicitudes'); assert.equal(scopeLabel('MANAGER', 'REQUESTS'), 'Vos y tu equipo directo');
});
test('export availability follows the approved roles and report kinds with predictable safe filenames', () => {
  assert.equal(canExport('IT_SUPPORT', 'ASSIGNMENTS'), true); assert.equal(canExport('ADMIN', 'ASSETS'), true);
  for (const role of ['HR', 'MANAGER', 'EMPLOYEE'] as const) assert.equal(canExport(role, 'ASSETS'), false);
  assert.equal(canExport('ADMIN', 'USERS'), false); assert.equal(canExport('ADMIN', 'REQUESTS'), false);
  assert.equal(exportFilename('ASSETS', new Date('2026-02-01T23:59:00Z')), 'track-it-assets-2026-02-01.csv');
  const table = reportTable('ASSIGNMENTS', [{ id: 'assignment', asset: 'AST-1', userName: 'Empleado', assignedAt: '2026-01-01T03:00:00Z', returnedAt: null, status: 'ACTIVE', assignedCondition: 'GOOD', returnedCondition: null } as AssignmentReport]);
  assert.equal(table.rows[0].cells[3], 'Vigente'); assert.equal(table.rows[0].cells[4], '—'); assert.equal(table.rows[0].cells[5], 'Bueno');
});
