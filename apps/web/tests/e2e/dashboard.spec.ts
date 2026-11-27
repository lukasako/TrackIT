import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment, withFixtureAdmin } from '../testApi';
import type { ApiUser } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { Dashboard } from '../../src/features/dashboard/api';
const password = 'Dashboard-Only42!';
const suffix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit)));
const users: Record<string, ApiUser> = {};
let category: Category;
test.beforeAll(async () => withFixtureAdmin(async admin => {
  for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE', 'OUTSIDE']) users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: `Panel ${suffix}`, lastName: key.replaceAll("_", " "), department: `Área ${suffix}`, email: `dashboard-${key.toLowerCase()}-${suffix}@example.invalid`, password, role: key === 'OUTSIDE' ? 'EMPLOYEE' : key, managerId: key === 'EMPLOYEE' ? users.MANAGER.id : null }) });
  category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Panel ${suffix}` }) });
  for (const key of ['EMPLOYEE', 'OUTSIDE']) {
    const asset = await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `Panel ${key} ${suffix}`, model: 'Equipo de prueba', categoryId: category.id, status: 'ACTIVE', condition: 'GOOD', location: { name: 'Sede panel', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética 50' } }) });
    await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: users[key].id }) });
  }
}));
async function login(page: BrowserPage, key: string) {
  await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(users[key].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click();
  await expect(page).toHaveURL(key === 'EMPLOYEE' ? /configuracion$/ : /\/$/);
}
test('dashboard uses real team metrics and recovers without showing fabricated zeros', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'MANAGER');
  const card = page.getByRole('article', { name: 'Activos', exact: true });
  await expect(card.locator('[data-metric-value]')).toHaveText('1');
  await expect(card).toContainText('Tu equipo directo');
  await expect(page.getByRole('article', { name: 'Solicitudes', exact: true })).toContainText('Vos y tu equipo directo');
  await expect(page.getByRole('region', { name: 'Activos por categoría', exact: true })).toContainText(category.name);
  await expect(page.getByRole('region', { name: 'Solicitudes por estado', exact: true })).toContainText('No hay registros');
  await page.screenshot({ path: info.outputPath('dashboard-mobile.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'Consultar activos', exact: true }).click(); await expect(page).toHaveURL(/activos$/);
  await page.route('**/api/v1/dashboard', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR' }) }));
  await page.goto('/'); await expect(page.getByRole('alert')).toBeVisible(); await expect(page.locator('[data-metric-value]')).toHaveCount(0);
  await page.unroute('**/api/v1/dashboard');
  let release: () => void = () => {}; const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/dashboard', async route => { await gate; await route.continue(); });
  try { await page.getByRole('button', { name: 'Reintentar', exact: true }).click(); await expect(page.getByText('Cargando indicadores…', { exact: true })).toBeVisible(); await expect(page.locator('[data-metric-value]')).toHaveCount(0); } finally { release(); }
  await expect(card.locator('[data-metric-value]')).toHaveText('1');
  await page.screenshot({ path: info.outputPath('dashboard-recovered.png'), fullPage: true, animations: 'disabled' });
});
test('dashboard permits HR and support global reads with HR personal requests and denies employees', async ({ page }) => withFixtureAdmin(async admin => {
  const global = await admin.request<Dashboard>('/dashboard');
  expect(global.distributions.assetCategories.find(item => item.key === category.id)?.count).toBe(2);
  for (const key of ['HR', 'IT_SUPPORT']) {
    const client = testClient(testEnvironment().base); await client.login(users[key].email, password);
    try { const data = await client.request<Dashboard>('/dashboard'); expect(data.scopes.assets).toBe('GLOBAL'); expect(data.scopes.requests).toBe(key === 'HR' ? 'OWN' : 'GLOBAL'); expect(data.metrics.assets.total).toBe(global.metrics.assets.total); if (key === 'HR') expect(data.metrics.requests.total).toBe(0); } finally { await client.logout(); }
  }
  await login(page, 'HR'); await expect(page.getByRole('article', { name: 'Activos', exact: true })).toContainText('Toda la organización'); await expect(page.getByRole('article', { name: 'Solicitudes', exact: true })).toContainText('Solo tus solicitudes'); await expect(page.getByRole('link', { name: 'Panel operativo', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const employee = testClient(testEnvironment().base); await employee.login(users.EMPLOYEE.email, password); try { await expect(employee.request('/dashboard')).rejects.toMatchObject({ status: 403 }); } finally { await employee.logout(); }
}));
test('employee home stays personal and never requests administrative metrics', async ({ page }) => {
  let calls = 0; page.on('request', request => { if (new URL(request.url()).pathname === '/api/v1/dashboard') calls++; });
  await login(page, 'EMPLOYEE'); await page.goto('/'); await expect(page).toHaveURL(/configuracion$/); await expect(page.getByRole('link', { name: 'Panel operativo', exact: true })).toHaveCount(0); expect(calls).toBe(0);
});
