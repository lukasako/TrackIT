import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment } from '../testApi';
import type { ApiUser, Page } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { ApiAssignment } from '../../src/features/assignments/api';

const password = 'Assignments-Only42!';
const suffix = crypto.randomUUID().slice(0, 8);
const accounts: Record<string, ApiUser> = {};
const assets: ApiAsset[] = [];
const location = { name: `Depósito ${suffix}`, country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética 30', type: 'WAREHOUSE' };
async function login(page: BrowserPage, role = 'ADMIN') {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(accounts[role].email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click();
  await expect(page).toHaveURL(role.startsWith('EMPLOYEE') ? /configuracion$/ : /usuarios$/);
}
test.beforeAll(async () => {
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(env.email, env.password);
  try {
    for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE', 'EMPLOYEE_TWO']) {
      accounts[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: `Asignaciones ${suffix}`, lastName: key, email: `assign-${key.toLowerCase()}-${suffix}@example.invalid`, password, role: key === 'EMPLOYEE_TWO' ? 'EMPLOYEE' : key, managerId: key.startsWith('EMPLOYEE') ? accounts.MANAGER.id : null }) });
    }
    const category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Asignaciones ${suffix}` }) });
    for (let index = 0; index < 6; index++) assets.push(await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `Equipo entregas ${suffix} ${index}`, model: 'Modelo sintético', categoryId: category.id, condition: 'GOOD', status: 'ACTIVE', location }) }));
    for (let index = 0; index < 21; index++) {
      const item = await admin.request<ApiAssignment>('/assignments', { method: 'POST', body: JSON.stringify({ assetId: assets[5].id, userId: accounts.EMPLOYEE.id, notes: `Histórico ${suffix}` }) });
      await admin.request(`/assignments/${item.id}/return`, { method: 'POST', body: JSON.stringify({ returnedCondition: 'GOOD' }) });
    }
  } finally { await admin.logout(); }
});

test('batch delivery, atomic reassignment and return preserve employee visibility and asset history', async ({ page }, info) => {
  await login(page); await page.goto('/asignaciones');
  await page.getByRole('button', { name: 'Nueva asignación', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: new RegExp(assets[0].code) }).check();
  await dialog.getByRole('checkbox', { name: new RegExp(assets[1].code) }).check();
  await dialog.getByRole('combobox', { name: 'Persona destinataria', exact: true }).selectOption(accounts.EMPLOYEE.id);
  await dialog.getByLabel('Observaciones de entrega').fill(`Entrega doble ${suffix}`);
  await dialog.getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Se registraron 2 asignaciones' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar asignaciones' }).fill(assets[0].code);
  let row = page.getByRole('row').filter({ hasText: assets[0].code });
  await row.getByRole('button', { name: 'Reasignar', exact: true }).click(); dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Persona destinataria', exact: true }).getByRole('option', { name: new RegExp(accounts.EMPLOYEE.email) })).toHaveCount(0);
  await dialog.getByRole('combobox', { name: 'Persona destinataria', exact: true }).selectOption(accounts.EMPLOYEE_TWO.id);
  await dialog.getByLabel('Condición al devolver').selectOption('FAIR');
  await dialog.getByLabel('Observaciones de devolución').fill(`Recuperado ${suffix}`);
  await dialog.getByLabel('Observaciones de entrega').fill(`Reentregado ${suffix}`);
  await dialog.getByRole('button', { name: 'Confirmar reasignación', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reasignación registrada' })).toBeVisible();
  await expect(row).toContainText(accounts.EMPLOYEE_TWO.email);
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(accounts.ADMIN.email, password);
  try {
    let history = await admin.request<Page<ApiAssignment>>(`/assets/${assets[0].id}/assignments`);
    expect(history.totalElements).toBe(2); expect(history.items[0].status).toBe('RETURNED'); expect(history.items[0].returnNotes).toBe(`Recuperado ${suffix}`); expect(history.items[1].status).toBe('ACTIVE'); expect(history.items[1].assignedCondition).toBe('FAIR');
    const person = testClient(env.base); await person.login(accounts.EMPLOYEE.email, password);
    try { const mine = await person.request<Page<{ id: string }>>('/me/assets'); expect(mine.items.map(item => item.id)).toContain(assets[1].id); expect(mine.items.map(item => item.id)).not.toContain(assets[0].id); } finally { await person.logout(); }
    const next = testClient(env.base); await next.login(accounts.EMPLOYEE_TWO.email, password);
    try { expect((await next.request<Page<{ id: string }>>('/me/assets')).items.map(item => item.id)).toContain(assets[0].id); } finally { await next.logout(); }
    await row.getByRole('button', { name: 'Registrar devolución', exact: true }).click(); dialog = page.getByRole('dialog');
    await dialog.getByLabel('Condición al devolver').selectOption('POOR');
    await dialog.getByLabel('Ubicación de recepción').selectOption(assets[1].locationId);
    await dialog.getByLabel('Observaciones de devolución').fill(`Devolución final ${suffix}`);
    await dialog.getByRole('button', { name: 'Confirmar devolución', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Devolución registrada' })).toBeVisible();
    const persisted = await admin.request<ApiAsset>(`/assets/${assets[0].id}`); expect(persisted.assignedUserId).toBeNull(); expect(persisted.condition).toBe('POOR'); expect(persisted.status).toBe('ACTIVE'); expect(persisted.locationId).toBe(assets[1].locationId);
    await page.getByRole('button', { name: 'Devueltas', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: assets[0].code })).toHaveCount(2);
    await page.reload(); await page.getByRole('button', { name: 'Devueltas', exact: true }).click(); await page.getByRole('searchbox', { name: 'Buscar asignaciones' }).fill(`Devolución final ${suffix}`);
    row = page.getByRole('row').filter({ hasText: assets[0].code }); await expect(row).toHaveCount(1); await row.getByRole('button', { name: 'Ver detalle', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText(`Devolución final ${suffix}`); await expect(page.getByRole('dialog')).toContainText(accounts.ADMIN.fullName);
    await page.getByRole('button', { name: 'Cerrar ventana' }).click();
    await page.goto('/activos'); await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(assets[0].code);
    await page.getByRole('row').filter({ hasText: assets[0].code }).getByRole('button', { name: /^Ver detalle/ }).click();
    await expect(page.getByRole('region', { name: 'Entregas y devoluciones del activo' })).toContainText(`Recuperado ${suffix}`);
    await page.getByRole('link', { name: 'Gestionar asignaciones de este activo' }).click(); await expect(page).toHaveURL(new RegExp(`assetId=${assets[0].id}`));
    await page.getByRole('button', { name: 'Todas', exact: true }).click(); await expect(page.getByRole('row').filter({ hasText: assets[0].code })).toHaveCount(2);
    await page.getByRole('button', { name: 'Quitar filtro de activo' }).click(); await page.getByRole('searchbox', { name: 'Buscar asignaciones' }).fill(`Histórico ${suffix}`);
    await expect(page.getByText('21 resultados. Los movimientos devueltos conservan su historial.', { exact: true })).toBeVisible();
    await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 }); await expect(page.getByRole('article').filter({ hasText: assets[5].code })).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('asignaciones-mobile.png'), fullPage: true, animations: 'disabled' });
    history = await admin.request<Page<ApiAssignment>>(`/assets/${assets[0].id}/assignments`); expect(history.items.every(item => item.status === 'RETURNED')).toBe(true);
  } finally { await admin.logout(); }
});

test('stale operators cannot partially batch assign or double return, and an uncertain write is never retried', async ({ browser }) => {
  const first = await browser.newContext(); const second = await browser.newContext();
  const page = await first.newPage(); const support = await second.newPage();
  const env = testEnvironment(); const client = testClient(env.base); await client.login(accounts.ADMIN.email, password);
  try {
    await login(page); await login(support, 'IT_SUPPORT');
    for (const current of [page, support]) {
      await current.goto('/asignaciones'); await current.getByRole('button', { name: 'Nueva asignación', exact: true }).click();
      await current.getByRole('dialog').getByRole('checkbox', { name: new RegExp(assets[2].code) }).check();
      await current.getByRole('dialog').getByRole('combobox', { name: 'Persona destinataria', exact: true }).selectOption(accounts.EMPLOYEE.id);
    }
    await page.getByRole('dialog').getByRole('checkbox', { name: new RegExp(assets[2].code) }).uncheck();
    await page.getByRole('dialog').getByRole('checkbox', { name: new RegExp(assets[5].code) }).check();
    await page.getByRole('dialog').getByRole('checkbox', { name: new RegExp(assets[2].code) }).check();
    await support.getByRole('dialog').getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
    await expect(support.getByRole('status').filter({ hasText: 'Asignación registrada' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('asignación activa');
    expect((await client.request<Page<ApiAssignment>>(`/assignments?assetId=${assets[2].id}&status=ACTIVE`)).totalElements).toBe(1);
    expect((await client.request<Page<ApiAssignment>>(`/assignments?assetId=${assets[5].id}&status=ACTIVE`)).totalElements).toBe(0);
    await page.getByRole('button', { name: 'Cerrar y actualizar registros' }).click();
    for (const current of [page, support]) {
      await current.getByRole('searchbox', { name: 'Buscar asignaciones' }).fill(assets[2].code);
      await current.getByRole('row').filter({ hasText: assets[2].code }).getByRole('button', { name: 'Registrar devolución', exact: true }).click();
      await current.getByRole('dialog').getByLabel('Condición al devolver').selectOption('GOOD');
    }
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar devolución', exact: true }).click(); await expect(page.getByRole('status').filter({ hasText: 'Devolución registrada' })).toBeVisible();
    await support.getByRole('dialog').getByRole('button', { name: 'Confirmar devolución', exact: true }).click(); await expect(support.getByRole('dialog').getByRole('alert')).toContainText('devuelta');
    expect((await client.request<Page<ApiAssignment>>(`/assignments?assetId=${assets[2].id}`)).totalElements).toBe(1);
    let writes = 0;
    await page.route('**/api/v1/assignments', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      writes++; await route.fetch(); await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'No pudimos confirmar la operación. Actualizá los registros.' }) });
    });
    await page.getByRole('button', { name: 'Nueva asignación', exact: true }).click();
    await page.getByRole('dialog').getByRole('checkbox', { name: new RegExp(assets[3].code) }).check();
    await page.getByRole('dialog').getByRole('combobox', { name: 'Persona destinataria', exact: true }).selectOption(accounts.EMPLOYEE.id);
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('No pudimos confirmar');
    expect(writes).toBe(1); expect((await client.request<Page<ApiAssignment>>(`/assignments?assetId=${assets[3].id}`)).totalElements).toBe(1);
    await page.getByRole('button', { name: 'Cerrar y actualizar registros' }).click();
    await page.getByRole('searchbox', { name: 'Buscar asignaciones' }).fill(assets[3].code);
    await expect(page.getByRole('row').filter({ hasText: assets[3].code })).toContainText(accounts.EMPLOYEE.email);
  } finally { await client.logout(); await first.close(); await second.close(); }
});

test('HR manager and employee cannot read operational assignments or mutate resources', async ({ browser }) => {
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(accounts.ADMIN.email, password);
  let assignment: ApiAssignment;
  try { assignment = await admin.request<ApiAssignment>('/assignments', { method: 'POST', body: JSON.stringify({ assetId: assets[4].id, userId: accounts.EMPLOYEE.id }) }); } finally { await admin.logout(); }
  for (const role of ['HR', 'MANAGER', 'EMPLOYEE']) {
    const context = await browser.newContext(); const page = await context.newPage(); const client = testClient(env.base);
    try {
      await login(page, role); await page.goto('/asignaciones'); await expect(page).toHaveURL(/acceso-denegado$/);
      await client.login(accounts[role].email, password);
      for (const path of ['/assignments', `/assignments/${assignment.id}`, `/assets/${assets[4].id}/assignments`]) await expect(client.request(path)).rejects.toMatchObject({ status: 403 });
      for (const [path, body] of [
        ['/assignments', { assetId: assets[4].id, userId: accounts.EMPLOYEE_TWO.id }],
        ['/assignments/batch', { assetIds: [assets[4].id], userId: accounts.EMPLOYEE_TWO.id }],
        [`/assignments/${assignment.id}/return`, { returnedCondition: 'GOOD' }],
        [`/assignments/${assignment.id}/reassign`, { returnedCondition: 'GOOD', userId: accounts.EMPLOYEE_TWO.id }],
      ] as const) await expect(client.request(path, { method: 'POST', body: JSON.stringify(body) })).rejects.toMatchObject({ status: 403 });
      if (role === 'EMPLOYEE') { const mine = await client.request<Page<{ id: string }>>('/me/assets'); expect(mine.items.map(item => item.id)).toContain(assets[4].id); }
    } finally { await client.logout(); await context.close(); }
  }
});
