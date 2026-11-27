import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment, withFixtureAdmin } from '../testApi';
import type { ApiUser, Page } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { MapLocationRecord, MapSummary } from '../../src/features/locations/mapData';
const password = 'Maps-Only42!'; const suffix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit))); const prefix = `Carto ${suffix}`;
const users: Record<string, ApiUser> = {}; const assets: ApiAsset[] = [];
const location = { name: 'Ubicación sintética', type: 'HOME', country: 'Argentina', province: 'Prueba', city: 'Prueba', address: 'Dirección sintética 10', latitude: -34.6, longitude: -58.4 };
test.beforeAll(async () => withFixtureAdmin(async admin => {
  for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE', 'OTHER']) users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: prefix, lastName: key.replaceAll("_", " "), email: `map-${key.toLowerCase()}-${suffix}@example.invalid`, password, role: key === 'OTHER' ? 'EMPLOYEE' : key, managerId: key === 'EMPLOYEE' ? users.MANAGER.id : null, location: key === 'EMPLOYEE' || key === 'OTHER' ? location : null }) });
  const category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: prefix }) });
  for (let index = 0; index < 23; index++) {
    const asset = await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `${prefix} equipo ${String(index).padStart(2, '0')}`, model: 'Modelo sintético', categoryId: category.id, status: 'ACTIVE', condition: 'GOOD', location: { ...location, type: 'OFFICE', latitude: index === 2 ? 0 : null, longitude: index === 2 ? 0 : null } }) }); assets.push(asset);
    if (index < 2) await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: users[index === 0 ? 'EMPLOYEE' : 'OTHER'].id }) });
  }
}));
async function login(page: BrowserPage, key: string) {
  await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(users[key].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click(); await expect(page).toHaveURL(key === 'EMPLOYEE' ? /configuracion$/ : /\/$/);
}
test('map filters and totals come from the full server scope and assigned equipment uses its user location', async ({ page }, info) => {
  await page.route('https://www.openstreetmap.org/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body>Mapa externo aislado</body></html>' }));
  await login(page, 'ADMIN'); await page.goto('/mapa'); await page.getByLabel('Buscar ubicaciones', { exact: true }).fill(prefix); await page.getByRole('combobox', { name: 'Tipo de registro', exact: true }).selectOption('ASSET');
  await expect(page.getByText('23 registros encontrados', { exact: true })).toBeVisible(); await expect(page.getByRole('region', { name: 'Totales del filtro' })).toContainText('23'); await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible(); await expect(page.getByText('23 registros encontrados', { exact: true })).toBeVisible();
  await page.getByLabel('Buscar ubicaciones', { exact: true }).fill(assets[0].name); await expect(page.getByText('1 registros encontrados', { exact: true })).toBeVisible(); const detail = page.getByRole('region', { name: 'Ubicación seleccionada', exact: true }); await expect(detail).toContainText('Ubicación registrada del usuario'); await expect(detail).toContainText('Asignado a'); await expect(page.locator('iframe')).toHaveCount(0); await detail.getByRole('button', { name: 'Mostrar mapa', exact: true }).click(); await expect(page.getByTitle('Mapa de la ubicación registrada')).toHaveAttribute('src', /marker=-34.6,-58.4$/);
  await page.getByLabel('Buscar ubicaciones', { exact: true }).fill(assets[2].name); await expect(detail).toContainText('Coordenadas registradas: 0, 0'); await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByLabel('Buscar ubicaciones', { exact: true }).fill(prefix); await page.getByRole('combobox', { name: 'Coordenadas', exact: true }).selectOption('false'); await expect(page.getByText('20 registros encontrados', { exact: true })).toBeVisible(); await expect(detail).toContainText('Sin coordenadas válidas registradas');
  await page.screenshot({ path: info.outputPath('mapa-escritorio.png'), fullPage: true });
  await page.route('**/api/v1/map/records?*', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR' }) })); await page.getByRole('button', { name: 'Actualizar ubicaciones', exact: true }).click(); await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByText('No encontramos resultados para este filtro.', { exact: true })).toHaveCount(0); await expect(detail).toHaveCount(0);
  await page.unroute('**/api/v1/map/records?*'); await page.getByRole('button', { name: 'Reintentar registros', exact: true }).click(); await expect(page.getByText('20 registros encontrados', { exact: true })).toBeVisible();
});
test('manager maps cannot disclose outside users assets or homes while HR and support see global records', async ({ page }, info) => withFixtureAdmin(async admin => {
  for (const key of ['MANAGER', 'HR', 'IT_SUPPORT', 'EMPLOYEE']) {
    const client = testClient(testEnvironment().base); await client.login(users[key].email, password);
    try {
      if (key === 'EMPLOYEE') { await expect(client.request('/map/records')).rejects.toMatchObject({ status: 403 }); await expect(client.request(`/map/locations/${users.OTHER.location!.id}`)).rejects.toMatchObject({ status: 403 }); continue; }
      const summary = await client.request<MapSummary>(`/map/summary?q=${encodeURIComponent(prefix)}`); expect(summary.total).toBe(key === 'MANAGER' ? 2 : 29);
      if (key === 'MANAGER') {
        for (const path of [`/map/records/USER/${users.OTHER.id}`, `/map/records/ASSET/${assets[1].id}`, `/map/locations/${users.OTHER.location!.id}`, `/map/users/${users.OTHER.id}/assets`]) await expect(client.request(path)).rejects.toMatchObject({ status: 404 });
        const mine = await client.request<Page<MapLocationRecord>>(`/map/users/${users.EMPLOYEE.id}/assets`); expect(mine.items.map(item => item.resourceId)).toEqual([assets[0].id]);
      } else expect((await client.request<MapLocationRecord>(`/map/records/USER/${users.OTHER.id}`)).resourceId).toBe(users.OTHER.id);
    } finally { await client.logout(); }
  }
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, 'MANAGER'); await page.goto('/mapa'); await expect(page.getByText('2 registros encontrados', { exact: true })).toBeVisible(); await page.getByRole('combobox', { name: 'Tipo de registro', exact: true }).selectOption('USER'); await expect(page.getByRole('region', { name: 'Activos del usuario' })).toContainText(assets[0].name); await expect(page.getByRole('region', { name: 'Registros de ubicación' })).not.toContainText(users.OTHER.fullName); await page.screenshot({ path: info.outputPath('mapa-mobile.png'), fullPage: true });
  expect((await admin.request<MapLocationRecord>(`/map/records/ASSET/${assets[0].id}`)).locationId).toBe(users.EMPLOYEE.location!.id);
}));
test('coordinates entered through user editing persist and changing the address clears the old position', async ({ page }) => withFixtureAdmin(async admin => {
  await login(page, 'ADMIN'); await page.goto('/usuarios'); await page.getByLabel('Buscar usuarios', { exact: true }).fill(users.EMPLOYEE.email); const row = page.getByRole('row').filter({ hasText: users.EMPLOYEE.email }); await row.getByRole('button', { name: 'Editar', exact: true }).click(); const form = page.getByRole('dialog');
  await expect(form.getByLabel('Latitud (opcional)', { exact: true })).toHaveValue('-34.6'); await form.getByLabel('Latitud (opcional)', { exact: true }).fill('-35'); await form.getByLabel('Longitud (opcional)', { exact: true }).fill('-59'); await form.getByRole('button', { name: 'Guardar cambios', exact: true }).click(); await expect(form).toHaveCount(0); expect((await admin.request<MapLocationRecord>(`/map/records/ASSET/${assets[0].id}`)).latitude).toBe(-35);
  await row.getByRole('button', { name: 'Editar', exact: true }).click(); await form.getByLabel('Dirección', { exact: true }).fill('Otra dirección sintética 20'); await expect(form.getByLabel('Latitud (opcional)', { exact: true })).toHaveValue(''); await expect(form.getByLabel('Longitud (opcional)', { exact: true })).toHaveValue(''); await form.getByRole('button', { name: 'Guardar cambios', exact: true }).click(); await expect(form).toHaveCount(0); expect((await admin.request<MapLocationRecord>(`/map/records/ASSET/${assets[0].id}`)).hasCoordinates).toBe(false);
  await page.goto('/activos'); await page.getByRole('button', { name: 'Registrar activo', exact: true }).click(); const assetForm = page.getByRole('dialog'); const name = `Coordenadas UI ${suffix}`;
  await assetForm.getByLabel('Nombre', { exact: false }).first().fill(name); await assetForm.getByLabel('Modelo', { exact: false }).fill('Modelo sintético'); await assetForm.getByLabel('Categoría', { exact: false }).selectOption({ label: prefix }); await assetForm.getByLabel('Nombre de ubicación', { exact: true }).fill('Sede sintética UI');
  for (const [label, value] of [['País', 'Argentina'], ['Provincia', 'Prueba'], ['Ciudad', 'Prueba'], ['Dirección', 'Dirección sintética 30'], ['Latitud (opcional)', '0']]) await assetForm.getByLabel(label, { exact: true }).fill(value);
  await assetForm.getByRole('button', { name: 'Registrar activo', exact: true }).click(); await expect(assetForm.getByRole('alert')).toContainText('ambas coordenadas'); await assetForm.getByLabel('Longitud (opcional)', { exact: true }).fill('0'); await assetForm.getByRole('button', { name: 'Registrar activo', exact: true }).click(); await expect(assetForm).toHaveCount(0);
  const created = await admin.request<Page<MapLocationRecord>>(`/map/records?kind=ASSET&q=${encodeURIComponent(name)}`); expect(created.items[0]).toMatchObject({ latitude: 0, longitude: 0, hasCoordinates: true, locationSource: 'ASSET_BASE' });

}));
