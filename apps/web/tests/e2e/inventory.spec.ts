import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment } from '../testApi';
import type { ApiUser } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
const password = 'Inventory-Only42!';
const suffix = crypto.randomUUID().slice(0, 8);
const accounts: Record<string, ApiUser> = {};
let category: Category;
let teamAsset: ApiAsset;
let outsideAsset: ApiAsset;
const location = { name: 'Sede de pruebas', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética 10', type: 'OFFICE' };
test.beforeAll(async () => {
 const env = testEnvironment(); const admin = testClient(env.base); await admin.login(env.email, env.password);
 try {
  for (const role of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE']) accounts[role] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: 'Inventory', lastName: role, email: `inventory-${role.toLowerCase()}-${suffix}@example.invalid`, password, role, managerId: role === 'EMPLOYEE' ? accounts.MANAGER.id : null }) });
  category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Catálogo ${suffix}` }) });
  for (let index = 0; index < 22; index++) {
   const asset = await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `Inventario ${suffix} ${String(index).padStart(2, '0')}`, model: 'Equipo de prueba', categoryId: category.id, serialNumber: `SER-${suffix}-${index}`, condition: 'GOOD', status: 'ACTIVE', location }) });
   if (index === 0) { teamAsset = asset; await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: accounts.EMPLOYEE.id }) }); }
   if (index === 1) outsideAsset = asset;
  }
 } finally { await admin.logout(); }
});
async function login(page: BrowserPage, role: string) {
 await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(accounts[role].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click();
 await expect(page).toHaveURL(role === 'EMPLOYEE' ? /configuracion$/ : /usuarios$/);
}
test('categories and assets persist with server pagination, duplicate validation, locations, renewal and history', async ({ page }, info) => {
 await login(page, 'ADMIN'); await page.goto('/categorias-activos');
 await page.getByRole('button', { name: 'Nueva categoría', exact: true }).click();
 let dialog = page.getByRole('dialog');
 const categoryName = `Equipos UI ${suffix}`;
 await dialog.getByLabel('Nombre de la categoría').fill(categoryName);
 await dialog.getByRole('button', { name: 'Crear categoría', exact: true }).click();
 await expect(page.getByRole('status').filter({ hasText: 'Categoría creada' })).toBeVisible();
 await page.goto('/activos');
 await page.getByRole('button', { name: 'Registrar activo', exact: true }).click(); dialog = page.getByRole('dialog');
 await dialog.getByLabel('Nombre', { exact: false }).first().fill(`Equipo UI ${suffix}`);
 await dialog.getByLabel('Modelo', { exact: false }).fill('Modelo persistente');
 await dialog.getByLabel('Categoría', { exact: false }).selectOption({ label: categoryName });
 await dialog.getByLabel('Número de serie', { exact: false }).fill(teamAsset.serialNumber!);
 await dialog.getByLabel('Nombre de ubicación', { exact: true }).fill('Oficina UI');
 await dialog.getByLabel('País', { exact: true }).fill('Argentina'); await dialog.getByLabel('Provincia', { exact: true }).fill('CABA'); await dialog.getByLabel('Ciudad', { exact: true }).fill('CABA'); await dialog.getByLabel('Dirección', { exact: true }).fill('Dirección de prueba 20');
 await dialog.getByLabel('Fecha de renovación (opcional)').fill('2027-05-20');
 await dialog.getByRole('button', { name: 'Registrar activo', exact: true }).click();
 await expect(dialog.getByRole('alert')).toContainText('serie');
 await dialog.getByLabel('Número de serie', { exact: false }).fill(`UI-${suffix}`);
 await dialog.getByRole('button', { name: 'Registrar activo', exact: true }).click();
 await expect(page.getByRole('status').filter({ hasText: 'Activo registrado' })).toBeVisible();
 await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(`Equipo UI ${suffix}`);
 let row = page.getByRole('row').filter({ hasText: `Equipo UI ${suffix}` });
 await row.getByRole('button', { name: /^Editar / }).click(); dialog = page.getByRole('dialog');
 await expect(dialog.getByLabel('Fecha de renovación (opcional)')).toHaveValue('2027-05-20');
 await dialog.getByLabel('Condición física', { exact: false }).selectOption('FAIR');
 await dialog.getByLabel('Estado operativo', { exact: false }).selectOption('INACTIVE');
 await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
 await page.reload(); await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(`Equipo UI ${suffix}`);
 row = page.getByRole('row').filter({ hasText: `Equipo UI ${suffix}` }); await expect(row).toContainText('Inactivo'); await expect(row).toContainText('Regular');
 await row.getByRole('button', { name: /^Ver detalle/ }).click();
 await expect(page.getByRole('region', { name: 'Historial del activo' })).toContainText('Datos actualizados');
 await expect(page.getByRole('dialog')).toContainText('2027-05-20');
 await page.getByRole('button', { name: 'Cerrar detalle', exact: true }).click();
 await page.goto('/categorias-activos'); await page.getByLabel('Buscar categorías').fill(categoryName);
 const categoryRow = page.getByRole('row').filter({ hasText: categoryName });
 await categoryRow.getByRole('button', { name: 'Editar', exact: true }).click();
 await page.getByRole('dialog').getByLabel('Nombre de la categoría').fill(`${categoryName} final`);
 await page.getByRole('dialog').getByRole('button', { name: 'Guardar cambios', exact: true }).click();
 await expect(categoryRow).toContainText('final');
 await categoryRow.getByRole('button', { name: 'Desactivar', exact: true }).click(); await expect(categoryRow).toContainText('Inactiva');
 await page.goto('/activos'); await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(`Equipo UI ${suffix}`);
 await expect(page.getByRole('row').filter({ hasText: `Equipo UI ${suffix}` })).toContainText(`${categoryName} final`);
 await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(`Inventario ${suffix}`);
 await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible();
 await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();
 await page.setViewportSize({ width: 390, height: 844 }); await expect(page.getByRole('heading', { name: 'Gestión de activos' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'Ver detalle', exact: true }).first()).toBeVisible();
 await page.screenshot({ path: info.outputPath('inventario-mobile.png'), fullPage: true, animations: 'disabled' });
});
test('support manages inventory, HR reads globally, manager sees only team and employee is denied', async ({ browser }) => {
 const env = testEnvironment();
 for (const role of ['IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE']) {
  const context = await browser.newContext(); const page = await context.newPage();
  try {
   await login(page, role); await page.goto('/activos');
   if (role === 'EMPLOYEE') { await expect(page).toHaveURL(/acceso-denegado$/); continue; }
   await expect(page.getByRole('heading', { name: 'Gestión de activos' })).toBeVisible();
   await expect(page.getByRole('button', { name: 'Registrar activo', exact: true })).toHaveCount(role === 'IT_SUPPORT' ? 1 : 0);
   await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(teamAsset.name);
   await expect(page.getByRole('row').filter({ hasText: teamAsset.name })).toBeVisible();
   if (role === 'MANAGER') {
    await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(outsideAsset.name);
    await expect(page.getByRole('heading', { name: 'No encontramos activos' })).toBeVisible();
   }
   const client = testClient(env.base); await client.login(accounts[role].email, password);
   try {
    if (role === 'MANAGER') await expect(client.request(`/assets/${outsideAsset.id}`)).rejects.toMatchObject({ status: 404 });
    if (role === 'HR' || role === 'MANAGER') await expect(client.request(`/assets/${teamAsset.id}/state`, { method: 'PUT', body: JSON.stringify({ status: 'LOST' }) })).rejects.toMatchObject({ status: 403 });
    if (role === 'IT_SUPPORT') {
      await client.request(`/assets/${outsideAsset.id}/state`, { method: 'PUT', body: JSON.stringify({ condition: 'FAIR' }) });
      const persisted = await client.request<ApiAsset>(`/assets/${outsideAsset.id}`); expect(persisted.condition).toBe('FAIR'); expect(persisted.status).toBe('ACTIVE');
    }
   } finally { await client.logout(); }
   if (role !== 'IT_SUPPORT') { await page.goto('/categorias-activos'); await expect(page).toHaveURL(/acceso-denegado$/); }
  } finally { await context.close(); }
 }
});
