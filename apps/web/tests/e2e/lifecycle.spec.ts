import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment } from '../testApi';
import type { ApiUser } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { ApiAssignment } from '../../src/features/assignments/api';
import type { ProcessDetail } from '../../src/features/employee-lifecycle/api';
const password = 'Lifecycle-Only42!'; const suffix = crypto.randomUUID().slice(0, 8);
const users: Record<string, ApiUser> = {}; let category: Category; let asset: ApiAsset; let own: ProcessDetail; let outside: ProcessDetail; let protectedProcess: ProcessDetail;
const dates = { startDate: '2026-11-01', targetDate: '2026-12-20' };
test.beforeAll(async () => {
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(env.email, env.password);
  try {
    for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'OTHER_MANAGER', 'NEW', 'EMPLOYEE', 'OUTSIDE']) {
      const role = key === 'OTHER_MANAGER' ? 'MANAGER' : ['NEW', 'OUTSIDE'].includes(key) ? 'EMPLOYEE' : key;
      users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: `Ciclo ${suffix}`, lastName: key, email: `cycle-${key.toLowerCase()}-${suffix}@example.invalid`, password, role, managerId: key === 'EMPLOYEE' ? users.MANAGER.id : key === 'OUTSIDE' ? users.OTHER_MANAGER.id : null }) });
    }
    category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Equipamiento ciclo ${suffix}` }) });
    asset = await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `Notebook ciclo ${suffix}`, model: 'Modelo sintético', categoryId: category.id, condition: 'GOOD', status: 'ACTIVE', location: { name: 'Sede ciclo', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética 40' } }) });
    own = await admin.request<ProcessDetail>('/employee-lifecycles', { method: 'POST', body: JSON.stringify({ userId: users.EMPLOYEE.id, type: 'ONBOARDING', ...dates }) });
    outside = await admin.request<ProcessDetail>('/employee-lifecycles', { method: 'POST', body: JSON.stringify({ userId: users.OUTSIDE.id, type: 'ONBOARDING', ...dates }) });
    protectedProcess = await admin.request<ProcessDetail>('/employee-lifecycles', { method: 'POST', body: JSON.stringify({ userId: users.IT_SUPPORT.id, type: 'OFFBOARDING', ...dates }) });
    for (const task of protectedProcess.tasks.filter(item => item.required)) await admin.request(`/employee-lifecycles/${protectedProcess.id}/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ completed: true }) });
    for (let index = 0; index < 21; index++) {
      const item = await admin.request<ProcessDetail>('/employee-lifecycles', { method: 'POST', body: JSON.stringify({ userId: users.NEW.id, type: 'ONBOARDING', notes: `Listado ciclo ${suffix}`, ...dates }) });
      await admin.request(`/employee-lifecycles/${item.id}/cancel`, { method: 'POST' });
    }
  } finally { await admin.logout(); }
});
async function login(page: BrowserPage, key: string) {
  await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(users[key].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click(); await expect(page).toHaveURL(key === 'EMPLOYEE' ? /configuracion$/ : /usuarios$/);
}
async function create(page: BrowserPage, type: 'ONBOARDING' | 'OFFBOARDING') {
  await page.goto('/ciclo-empleado'); await page.getByRole('button', { name: 'Nuevo proceso', exact: true }).click(); const form = page.getByRole('dialog', { name: 'Iniciar proceso' });
  await form.getByRole('combobox', { name: 'Tipo de proceso', exact: true }).selectOption(type); await form.getByRole('combobox', { name: 'Persona', exact: true }).selectOption(users.NEW.id);
  await form.getByLabel('Fecha de inicio').fill(dates.startDate); await form.getByLabel('Fecha objetivo').fill(dates.targetDate); await form.getByLabel('Observaciones').fill(`Proceso real ${suffix}`); await form.getByRole('button', { name: 'Crear proceso', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Detalle del proceso' })).toContainText(users.NEW.fullName);
  const id = new URL(page.url()).searchParams.get('processId'); expect(id).toBeTruthy(); return id!;
}
test('onboarding requires equipment and offboarding recovers it before closing and disabling the account', async ({ page }, info) => {
  await login(page, 'ADMIN'); const onboardingId = await create(page, 'ONBOARDING'); let dialog = page.getByRole('dialog', { name: 'Detalle del proceso' });
  await dialog.getByRole('button', { name: 'Editar necesidades', exact: true }).click(); await dialog.getByRole('button', { name: 'Agregar necesidad', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Categoría requerida 1', exact: true }).selectOption(category.id); await dialog.getByRole('button', { name: 'Guardar necesidades', exact: true }).click();
  await expect(dialog.getByRole('region', { name: 'Necesidades de equipamiento' })).toContainText('Pendientes: 1');
  for (const title of ['Validar datos del usuario', 'Coordinar accesos', 'Preparar equipamiento']) { await dialog.getByRole('checkbox', { name: title, exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: title, exact: true })).toBeChecked(); }
  await dialog.getByRole('button', { name: 'Completar proceso', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('equipamiento');
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(users.ADMIN.email, password);
  const employee = testClient(env.base);
  try {
    const assignment = await admin.request<ApiAssignment>('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: users.NEW.id }) });
    await dialog.getByRole('button', { name: 'Actualizar proceso', exact: true }).click(); await dialog.getByRole('button', { name: new RegExp(`Vincular ${asset.code}`) }).click();
    await expect(dialog.getByRole('region', { name: 'Necesidades de equipamiento' })).toContainText('Pendientes: 0');
    await dialog.getByRole('checkbox', { name: 'Registrar entrega de activos', exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: 'Registrar entrega de activos', exact: true })).toBeChecked();
    await dialog.getByRole('button', { name: 'Completar proceso', exact: true }).click(); await expect(dialog.getByRole('button', { name: 'Completar proceso', exact: true })).toHaveCount(0);
    expect((await admin.request<ProcessDetail>(`/employee-lifecycles/${onboardingId}`)).status).toBe('COMPLETED');
    const offboardingId = await create(page, 'OFFBOARDING'); dialog = page.getByRole('dialog', { name: 'Detalle del proceso' });
    await employee.login(users.NEW.email, password);
    await expect(dialog.getByRole('region', { name: 'Activos pendientes de devolución' })).toContainText(asset.code);
    await dialog.getByRole('checkbox', { name: 'Recuperar activos asignados', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('devoluciones'); await expect(dialog.getByRole('checkbox', { name: 'Recuperar activos asignados', exact: true })).not.toBeChecked();
    await dialog.getByRole('button', { name: `Registrar devolución de ${asset.code}`, exact: true }).click(); const returning = page.getByRole('dialog', { name: 'Registrar devolución' });
    await returning.getByRole('combobox', { name: 'Condición al devolver', exact: true }).selectOption('FAIR'); await returning.getByLabel('Observaciones de devolución').fill('Equipo recuperado desde el proceso'); await returning.getByRole('button', { name: 'Confirmar devolución', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Activos pendientes de devolución · 0', exact: true })).toBeVisible();
    for (const title of ['Confirmar fecha de egreso', 'Recuperar activos asignados', 'Coordinar revocación de accesos', 'Validar cierre con RR. HH.']) { await dialog.getByRole('checkbox', { name: title, exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: title, exact: true })).toBeChecked(); }
    await dialog.getByRole('button', { name: 'Completar proceso', exact: true }).click(); await dialog.getByRole('button', { name: 'Confirmar cierre e inactivar', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Confirmar cierre e inactivar', exact: true })).toHaveCount(0);
    expect((await admin.request<ProcessDetail>(`/employee-lifecycles/${offboardingId}`)).status).toBe('COMPLETED'); expect((await admin.request<ApiUser>(`/users/${users.NEW.id}`)).status).toBe('INACTIVE');
    const persisted = await admin.request<ApiAsset>(`/assets/${asset.id}`); expect(persisted.condition).toBe('FAIR'); expect(persisted.status).toBe('ACTIVE'); expect(persisted.assignedUserId).toBeNull();
    await expect(employee.request('/me')).rejects.toMatchObject({ status: 401 }); expect((await admin.request<ApiAssignment>(`/assignments/${assignment.id}`)).status).toBe('RETURNED');
    await page.reload(); await expect(page.getByRole('dialog', { name: 'Detalle del proceso' })).toContainText('Completado');
    await page.getByRole('button', { name: 'Cerrar detalle', exact: true }).click(); await page.getByRole('searchbox', { name: 'Buscar procesos' }).fill(`Listado ciclo ${suffix}`);
    await expect(page.getByText('21 procesos encontrados', { exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: info.outputPath('ciclo-mobile.png'), fullPage: true, animations: 'disabled' });
  } finally { await admin.logout(); await employee.logout(); }
});

test('task responsibilities, manager scope, cancellation and protected account closure are enforced by server', async ({ browser }) => {
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(users.ADMIN.email, password);
  try {
    for (const role of ['MANAGER', 'HR', 'IT_SUPPORT', 'EMPLOYEE']) {
      const context = await browser.newContext(); const page = await context.newPage(); const client = testClient(env.base);
      try {
        await login(page, role); await client.login(users[role].email, password); await page.goto(`/ciclo-empleado?processId=${own.id}`);
        if (role === 'EMPLOYEE') { await expect(page).toHaveURL(/acceso-denegado$/); await expect(client.request(`/employee-lifecycles/${own.id}`)).rejects.toMatchObject({ status: 403 }); continue; }
        const dialog = page.getByRole('dialog', { name: 'Detalle del proceso' }); await expect(dialog).toContainText(users.EMPLOYEE.fullName);
        const accountTask = own.tasks.find(task => task.code === 'account')!; const accessTask = own.tasks.find(task => task.code === 'access')!; const equipmentTask = own.tasks.find(task => task.code === 'equipment')!;
        if (role === 'MANAGER') {
          await expect(page.getByRole('button', { name: 'Nuevo proceso', exact: true })).toHaveCount(0); await dialog.getByRole('checkbox', { name: accountTask.title, exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: accountTask.title, exact: true })).toBeChecked(); await expect(dialog.getByRole('checkbox', { name: accessTask.title, exact: true })).toBeDisabled();
          await expect(client.request(`/employee-lifecycles/${outside.id}`)).rejects.toMatchObject({ status: 404 });
          await expect(client.request(`/employee-lifecycles/${own.id}/tasks/${accessTask.id}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })).rejects.toMatchObject({ status: 403 });
          await admin.request(`/employee-lifecycles/${own.id}/cancel`, { method: 'POST' }); await dialog.getByRole('checkbox', { name: 'Completar bienvenida y políticas', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('en curso'); await dialog.getByRole('button', { name: 'Actualizar proceso', exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: accountTask.title, exact: true })).toBeDisabled();
        } else if (role === 'HR') {
          await dialog.getByRole('button', { name: 'Reabrir proceso', exact: true }).click(); await dialog.getByRole('button', { name: 'Editar necesidades', exact: true }).click(); await dialog.getByRole('button', { name: 'Agregar necesidad', exact: true }).click(); await dialog.getByRole('combobox', { name: 'Categoría requerida 1', exact: true }).selectOption(category.id); await dialog.getByRole('button', { name: 'Guardar necesidades', exact: true }).click(); await expect(dialog.getByRole('region', { name: 'Necesidades de equipamiento' })).toContainText(category.name);
          await expect(dialog.getByRole('checkbox', { name: equipmentTask.title, exact: true })).toBeDisabled(); await expect(client.request(`/employee-lifecycles/${own.id}/tasks/${equipmentTask.id}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })).rejects.toMatchObject({ status: 403 });
          await page.goto(`/ciclo-empleado?processId=${protectedProcess.id}`); await expect(page.getByRole('dialog')).toContainText('administrador autorizado'); await expect(page.getByRole('button', { name: 'Completar proceso', exact: true })).toHaveCount(0); await expect(client.request(`/employee-lifecycles/${protectedProcess.id}/complete`, { method: 'POST' })).rejects.toMatchObject({ status: 403 });
        } else {
          await expect(dialog.getByRole('checkbox', { name: accountTask.title, exact: true })).toBeDisabled(); await dialog.getByRole('checkbox', { name: accessTask.title, exact: true }).click(); await expect(dialog.getByRole('checkbox', { name: accessTask.title, exact: true })).toBeChecked(); await expect(client.request(`/employee-lifecycles/${own.id}/tasks/${accountTask.id}`, { method: 'PUT', body: JSON.stringify({ completed: false }) })).rejects.toMatchObject({ status: 403 });
        }
      } finally { await client.logout(); await context.close(); }
    }
  } finally { await admin.logout(); }
});
