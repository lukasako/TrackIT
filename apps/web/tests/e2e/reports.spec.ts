import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { testClient, testEnvironment, withFixtureAdmin } from '../testApi';
import type { ApiUser, Page } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { AssignmentReport, ReportRow, RequestReport } from '../../src/features/reports/api';
const password = 'Reports-Only42!'; const suffix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit))); const prefix = `Reportes ${suffix}`;
const users: Record<string, ApiUser> = {}; const assets: ApiAsset[] = [];
test.beforeAll(async () => withFixtureAdmin(async admin => {
  for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE', 'OTHER']) users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: prefix, lastName: key.replaceAll("_", " "), email: `report-${key.toLowerCase()}-${suffix}@example.invalid`, password, role: key === 'OTHER' ? 'EMPLOYEE' : key, managerId: key === 'EMPLOYEE' ? users.MANAGER.id : null }) });
  const category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: prefix }) });
  for (let index = 0; index < 22; index++) assets.push(await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `${index === 0 ? '=SUM(1,2) ' : ''}${prefix} ${String(index).padStart(2, '0')}`, model: 'Modelo sintético', categoryId: category.id, status: index === 21 ? 'INACTIVE' : 'ACTIVE', condition: 'GOOD', location: { name: prefix, country: 'Argentina', province: 'Prueba', city: 'Prueba', address: 'Dirección sintética 10' } }) }));
  const first = await admin.request<{ id: string }>('/assignments', { method: 'POST', body: JSON.stringify({ assetId: assets[0].id, userId: users.EMPLOYEE.id }) });
  await admin.request(`/assignments/${first.id}/return`, { method: 'POST', body: JSON.stringify({ returnedCondition: 'GOOD' }) });
  for (const [asset, person] of [[assets[0], users.EMPLOYEE], [assets[1], users.OTHER]]) await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: person.id }) });
  for (const key of ['HR', 'MANAGER', 'EMPLOYEE', 'OTHER']) {
    const client = testClient(testEnvironment().base); await client.login(users[key].email, password);
    try { await client.request('/requests', { method: 'POST', body: JSON.stringify({ type: 'SUPPORT', title: `${prefix} ${key}`, description: 'Solicitud sintética para reportes' }) }); } finally { await client.logout(); }
  }
}));
async function login(page: BrowserPage, key: string) {
  await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(users[key].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click(); await expect(page).toHaveURL(key === 'EMPLOYEE' ? /configuracion$/ : /\/$/);
}
async function search(page: BrowserPage, q: string) { await page.getByLabel('Buscar en el reporte', { exact: true }).fill(q); await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click(); }
test('server report pagination and CSV export include every filtered row and neutralize spreadsheet formulas', async ({ page }, info) => {
  await login(page, 'ADMIN'); await page.goto('/reportes'); await search(page, prefix); await expect(page.getByText('22 registros encontrados', { exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();
  const event = page.waitForEvent('download'); await page.getByRole('button', { name: 'Exportar CSV', exact: true }).click(); const file = await event; const text = await readFile((await file.path())!, 'utf8'); expect(file.suggestedFilename()).toMatch(/^track-it-assets-\d{4}-\d{2}-\d{2}\.csv$/); expect(text.startsWith('\uFEFF')).toBe(true); expect(text.trimEnd().split('\r\n')).toHaveLength(23); expect(text).toContain(`"'=SUM(1,2) ${prefix} 00"`);
  await page.getByLabel('Buscar en el reporte', { exact: true }).fill('sin-aplicar'); await expect(page.getByRole('button', { name: 'Exportar CSV', exact: true })).toBeDisabled(); await page.getByLabel('Buscar en el reporte', { exact: true }).fill(prefix);
  await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('INACTIVE'); await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click(); await expect(page.getByText('1 registros encontrados', { exact: true })).toBeVisible();
  await page.getByLabel('Desde', { exact: true }).fill('2026-12-31'); await page.getByLabel('Hasta', { exact: true }).fill('2026-01-01'); await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('fecha inicial');
  await page.getByRole('button', { name: 'Limpiar filtros', exact: true }).click(); await page.getByRole('combobox', { name: 'Tipo de reporte', exact: true }).selectOption('ASSIGNMENTS'); await search(page, users.EMPLOYEE.fullName); await expect(page.getByText('2 registros encontrados', { exact: true })).toBeVisible(); await expect(page.getByRole('table')).toContainText('Devuelta');
  await page.screenshot({ path: info.outputPath('reportes-escritorio.png'), fullPage: true });
});
test('HR and managers read authorized histories and personal requests but cannot export or elevate query scope', async ({ page }, info) => withFixtureAdmin(async admin => {
  for (const key of ['HR', 'MANAGER', 'EMPLOYEE']) {
    const client = testClient(testEnvironment().base); await client.login(users[key].email, password);
    try {
      if (key === 'EMPLOYEE') { await expect(client.request('/reports/ASSETS')).rejects.toMatchObject({ status: 403 }); await expect(client.downloadCsv('/reports/ASSETS/export')).rejects.toMatchObject({ status: 403 }); continue; }
      const history = await client.request<Page<AssignmentReport>>(`/reports/ASSIGNMENTS?q=${encodeURIComponent(prefix)}`); expect(history.totalElements).toBe(key === 'HR' ? 3 : 2);
      const requests = await client.request<Page<RequestReport>>(`/reports/REQUESTS?q=${encodeURIComponent(prefix)}`); expect(requests.items.map(item => item.requesterId).sort()).toEqual((key === 'HR' ? [users.HR.id] : [users.MANAGER.id, users.EMPLOYEE.id]).sort());
      await expect(client.downloadCsv('/reports/ASSIGNMENTS/export')).rejects.toMatchObject({ status: 403 });
      if (key === 'MANAGER') expect((await client.request<Page<ReportRow>>(`/reports/ASSIGNMENTS?userId=${users.OTHER.id}`)).totalElements).toBe(0);
    } finally { await client.logout(); }
  }
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, 'HR'); await page.goto('/reportes'); await page.getByRole('combobox', { name: 'Tipo de reporte', exact: true }).selectOption('REQUESTS'); await search(page, prefix); await expect(page.getByText('1 registros encontrados', { exact: true })).toBeVisible(); await expect(page.getByText('Alcance: Solo tus solicitudes.', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Exportar CSV', exact: true })).toHaveCount(0); await page.screenshot({ path: info.outputPath('reportes-mobile.png'), fullPage: true });
  await expect(admin.downloadCsv('/reports/USERS/export')).rejects.toMatchObject({ status: 400 });
}));
test('support export errors and empty queries never download fake or partial files', async ({ page }) => {
  await login(page, 'IT_SUPPORT'); await page.goto('/reportes'); await search(page, prefix); await expect(page.getByText('22 registros encontrados', { exact: true })).toBeVisible();
  let calls = 0; let downloads = 0; page.on('download', () => { downloads++; });
  await page.route('**/api/v1/reports/ASSETS/export?*', async route => { calls++; await route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ code: 'EXPORT_TOO_LARGE', message: 'La exportación supera 10000 registros. Aplicá filtros para reducirla.' }) }); }); await page.getByRole('button', { name: 'Exportar CSV', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('10000'); expect(calls).toBe(1); expect(downloads).toBe(0); await page.unroute('**/api/v1/reports/ASSETS/export?*');
  await page.route('**/api/v1/reports/ASSETS?*', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR' }) })); await page.getByRole('button', { name: 'Actualizar reporte', exact: true }).click(); await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByText('No hay resultados para este filtro.', { exact: true })).toHaveCount(0); await page.unroute('**/api/v1/reports/ASSETS?*'); await page.getByRole('button', { name: 'Reintentar reporte', exact: true }).click(); await expect(page.getByText('22 registros encontrados', { exact: true })).toBeVisible();
  await search(page, `inexistente-${suffix}`); await expect(page.getByText('No hay resultados para este filtro.', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Exportar CSV', exact: true })).toBeDisabled();
});
