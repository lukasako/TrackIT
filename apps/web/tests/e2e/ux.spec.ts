import { test, expect, type Locator } from '@playwright/test';
import { testClient, testEnvironment, withFixtureAdmin } from '../testApi';
import type { ApiUser } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { ShipmentDetail } from '../../src/features/shipments/api';
import type { RequestDetail } from '../../src/features/requests/api';

test('desktop dialogs separate sections, status changes release assets and narrow screens remain usable', async ({ page }) => {
  await withFixtureAdmin(async admin => {
    const suffix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit)));
    const password = 'Ux-Only42!';
    async function person(role: string, managerId?: string) {
      return admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: 'Prueba', lastName: `${role.replaceAll("_", " ")} ${suffix}`, email: `ux-${role}-${suffix}@example.invalid`, password, role, managerId, location: { type: 'HOME', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Domicilio sintético' } }) });
    }
    const operator = await person('ADMIN');
    const manager = await person('MANAGER');
    const employee = await person('EMPLOYEE', manager.id);
    const category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `UX ${suffix}` }) });
    async function asset(name: string) {
      return admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `${name} ${suffix}`, model: 'Modelo de prueba', categoryId: category.id, status: 'ACTIVE', condition: 'GOOD', location: { name: 'Oficina de pruebas', type: 'OFFICE', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética' } }) });
    }
    const unit = await asset('Equipo UX');
    await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: unit.id, userId: employee.id }) });
    const second = await asset('Equipo para egreso');
    await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: second.id, userId: employee.id }) });
    const own = testClient(testEnvironment().base);
    await own.login(employee.email, password);
    const request = await own.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type: 'ACCESS_REQUEST', title: `Acceso UX ${suffix}`, description: 'Necesito acceso a una herramienta de trabajo.' }) });
    const process = await admin.request<{id: string}>('/employee-lifecycles', { method: 'POST', body: JSON.stringify({ userId: employee.id, type: 'OFFBOARDING', startDate: '2026-11-01', targetDate: '2026-12-20' }) });
    await page.goto('/iniciar-sesion');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(operator.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Acceso según tu rol', { exact: true })).toHaveCount(0);
    async function fits(dialog: Locator) {
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await page.goto('/usuarios');
    await page.getByLabel('Buscar usuarios').fill(employee.email);
    const row = page.getByRole('row').filter({ hasText: employee.email });
    await row.getByRole('button', { name: 'Editar', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await fits(dialog);
    const sections = dialog.locator('fieldset > section');
    const left = await sections.nth(0).boundingBox(); const right = await sections.nth(1).boundingBox();
    expect(right!.x).toBeGreaterThan(left!.x + left!.width);
    await dialog.screenshot({ path: '/tmp/trackit-ux-usuarios.png' });
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await row.getByRole('button', { name: 'Restablecer contraseña', exact: true }).click();
    dialog = page.getByRole('dialog'); await fits(dialog);
    await dialog.screenshot({ path: '/tmp/trackit-ux-contrasena.png' });
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.goto('/activos');
    await page.getByRole('searchbox', { name: 'Buscar en inventario' }).fill(unit.code);
    await page.getByRole('button', { name: `Editar ${unit.code}`, exact: true }).click();
    dialog = page.getByRole('dialog'); await fits(dialog);
    await dialog.getByLabel('Estado operativo', { exact: false }).selectOption('LOST');
    await expect(dialog).toContainText('se cerrará la asignación actual');
    await dialog.screenshot({ path: '/tmp/trackit-ux-activo.png' });
    await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Se cerró la asignación' })).toContainText(employee.fullName);
    expect((await own.request<{items: ApiAsset[]}>('/me/assets')).items.some(item => item.id === unit.id)).toBe(false);
    await page.getByRole('button', { name: `Ver detalle de ${unit.code}`, exact: true }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('region', { name: 'Entregas y devoluciones del activo' })).toContainText('Finalizada sin devolución');
    await dialog.screenshot({ path: '/tmp/trackit-ux-detalle-activo.png' });

    await page.goto(`/solicitudes?requestId=${request.id}`);
    dialog = page.getByRole('dialog'); await fits(dialog);
    await expect(dialog.getByRole('heading', { name: 'Pedido del usuario' })).toBeVisible();
    await expect(dialog.getByRole('form', { name: 'Solicitar aprobación del Manager' })).toBeVisible();
    await dialog.screenshot({ path: '/tmp/trackit-ux-solicitud.png' });
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await dialog.screenshot({ path: '/tmp/trackit-ux-solicitud-oscuro.png' });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await page.goto(`/ciclo-empleado?processId=${process.id}`);
    dialog = page.getByRole('dialog'); await fits(dialog);
    await expect(dialog.getByRole('heading', { name: 'Checklist del proceso' })).toBeVisible();
    await dialog.screenshot({ path: '/tmp/trackit-ux-egreso.png' });
    const deliveryAsset = await asset('Equipo para envío');
    let shipment = await admin.request<ShipmentDetail>('/shipments', { method: 'POST', body: JSON.stringify({ recipientId: employee.id, direction: 'OUTBOUND', purpose: 'NEW_ASSET', deliveryMethod: 'OFFICE_PICKUP', siteLocationId: deliveryAsset.locationId, assetIds: [deliveryAsset.id] }) });
    for (const status of ['APPROVED', 'PREPARING']) await admin.request(`/shipments/${shipment.id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    shipment = await admin.request<ShipmentDetail>(`/shipments/${shipment.id}`);
    await admin.request(`/shipments/${shipment.id}/receipts`, { method: 'POST', body: JSON.stringify({ items: [{ shipmentAssetId: shipment.assets[0].id, condition: 'GOOD' }] }) });
    await page.goto(`/envios?shipmentId=${shipment.id}`);
    dialog = page.getByRole('dialog'); await fits(dialog);
    const history = dialog.getByRole('region', { name: 'Historial del envío' });
    await expect(history).toContainText('Estado actualizado: Pendiente → Aprobado');
    await expect(history).toContainText('Estado actualizado: Aprobado → En preparación');
    await expect(history).toContainText('Recepción registrada · 1 equipo recibido en total · Entregado');
    await history.scrollIntoViewIfNeeded();
    await dialog.screenshot({ path: '/tmp/trackit-ux-envio.png' });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/usuarios');
    await page.getByLabel('Buscar usuarios').fill(employee.email);
    await page.getByRole('article').filter({ hasText: employee.email }).getByRole('button', { name: 'Editar', exact: true }).click();
    dialog = page.getByRole('dialog'); await fits(dialog);
    expect(await dialog.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(390);
    await dialog.screenshot({ path: '/tmp/trackit-ux-mobile.png' });
    await own.logout();
  });
});
