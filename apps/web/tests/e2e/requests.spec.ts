import { test, expect, type Page as BrowserPage } from '@playwright/test';
import { testClient, testEnvironment, withFixtureAdmin } from '../testApi';
import type { ApiUser, Page } from '../../src/features/users/api';
import type { ApiAsset, Category } from '../../src/features/assets/api';
import type { RequestDetail } from '../../src/features/requests/api';
const password = 'Requests-Only42!'; const suffix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit)));
const users: Record<string, ApiUser> = {}; let category: Category; let ownAsset: ApiAsset; let otherAsset: ApiAsset; let timeline: RequestDetail; let race: RequestDetail; let selfApproval: RequestDetail;
test.beforeAll(async () => withFixtureAdmin(async admin => {
  for (const key of ['ADMIN', 'IT_SUPPORT', 'HR', 'OTHER_MANAGER', 'MANAGER', 'EMPLOYEE', 'OTHER', 'NO_MANAGER']) {
    const role = key === 'OTHER_MANAGER' ? 'MANAGER' : ['OTHER', 'NO_MANAGER'].includes(key) ? 'EMPLOYEE' : key;
    users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: `Solicitudes ${suffix}`, lastName: key.replaceAll("_", " "), email: `request-${key.toLowerCase()}-${suffix}@example.invalid`, password, role, managerId: key === 'EMPLOYEE' ? users.MANAGER.id : ['MANAGER', 'OTHER'].includes(key) ? users.OTHER_MANAGER.id : null }) });
  }
  category = await admin.request<Category>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Solicitudes ${suffix}` }) });
  for (const key of ['EMPLOYEE', 'OTHER']) {
    const asset = await admin.request<ApiAsset>('/assets', { method: 'POST', body: JSON.stringify({ name: `Equipo solicitudes ${key} ${suffix}`, model: 'Modelo sintético', categoryId: category.id, condition: 'GOOD', status: 'ACTIVE', location: { name: 'Sede solicitudes', country: 'Argentina', province: 'CABA', city: 'CABA', address: 'Dirección sintética 50' } }) });
    await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: users[key].id }) }); if (key === 'EMPLOYEE') ownAsset = asset; else otherAsset = asset;
  }
  const env = testEnvironment(); const employee = testClient(env.base); await employee.login(users.EMPLOYEE.email, password);
  try {
    timeline = await employee.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type: 'SUPPORT', title: `Comentarios ${suffix}`, description: 'Seguimiento real' }) });
    for (let index = 0; index < 21; index++) await employee.request(`/requests/${timeline.id}/comments`, { method: 'POST', body: JSON.stringify({ body: `Comentario ${index} ${suffix}` }) });
    race = await employee.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type: 'NEW_ASSET', title: `Decisión concurrente ${suffix}`, description: 'Equipamiento requerido', requestedItems: [{ categoryId: category.id, description: 'Monitor', quantity: 1 }] }) });
    for (let index = 0; index < 21; index++) await employee.request('/requests', { method: 'POST', body: JSON.stringify({ type: 'SUPPORT', title: `Listado solicitudes ${suffix} ${index}`, description: 'Prueba de paginación', priority: 'LOW' }) });
  } finally { await employee.logout(); }
  const manager = testClient(env.base); await manager.login(users.MANAGER.email, password);
  try { selfApproval = await manager.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type: 'NEW_ASSET', title: `Propia Manager ${suffix}`, description: 'Equipo para mí', requestedItems: [{ categoryId: category.id, description: 'Equipo', quantity: 1 }] }) }); } finally { await manager.logout(); }
}));
async function login(page: BrowserPage, key: string) {
  await page.goto('/iniciar-sesion'); await page.getByLabel('Correo electrónico', { exact: true }).fill(users[key].email); await page.getByLabel('Contraseña', { exact: true }).fill(password); await page.getByRole('button', { name: 'Ingresar a Track IT', exact: true }).click(); await expect(page).toHaveURL(users[key].role === 'EMPLOYEE' ? /configuracion$/ : /\/$/);
}
async function startForm(page: BrowserPage, type: string, title: string) {
  await page.goto('/solicitudes'); await page.getByRole('button', { name: 'Nueva solicitud', exact: true }).click(); const form = page.getByRole('dialog', { name: 'Nueva solicitud' });
  await form.getByRole('combobox', { name: 'Tipo de solicitud', exact: true }).selectOption(type); await form.getByLabel('Título', { exact: true }).fill(title); await form.getByLabel('Descripción', { exact: true }).fill('Descripción de prueba persistente'); return form;
}
async function detailId(page: BrowserPage) {
  await expect(page.getByRole('dialog', { name: 'Detalle de solicitud' })).toBeVisible(); const id = new URL(page.url()).searchParams.get('requestId'); expect(id).toBeTruthy(); return id!;
}
test('equipment approval leads to real support treatment comments reopening and final closure', async ({ browser }) => {
  const employeeContext = await browser.newContext(); const managerContext = await browser.newContext(); const supportContext = await browser.newContext();
  const employeePage = await employeeContext.newPage(); const managerPage = await managerContext.newPage(); const supportPage = await supportContext.newPage();
  const env = testEnvironment(); const admin = testClient(env.base); await admin.login(users.ADMIN.email, password);
  try {
    await login(employeePage, 'EMPLOYEE'); let form = await startForm(employeePage, 'NEW_ASSET', `Equipamiento UI ${suffix}`);
    await form.getByRole('combobox', { name: 'Categoría del artículo 1', exact: true }).selectOption(category.id); await form.getByLabel('Descripción del artículo 1', { exact: true }).fill('Monitor adicional'); await form.getByLabel('Cantidad del artículo 1').fill('2'); await form.getByRole('combobox', { name: 'Prioridad', exact: true }).selectOption('HIGH'); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click();
    const id = await detailId(employeePage); await expect(employeePage.getByRole('dialog')).toContainText('Pendiente de aprobación');
    await expect(admin.request(`/requests/${id}/decision`, { method: 'POST', body: JSON.stringify({ approved: true }) })).rejects.toMatchObject({ status: 403 }); await expect(admin.request(`/requests/${id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'IN_PROGRESS' }) })).rejects.toMatchObject({ status: 409 });
    await login(managerPage, 'MANAGER'); await managerPage.goto(`/solicitudes?requestId=${id}`); await expect(managerPage.getByRole('button', { name: 'Cancelar solicitud', exact: true })).toHaveCount(0); await managerPage.getByRole('button', { name: 'Aprobar solicitud', exact: true }).click(); await expect(managerPage.getByRole('dialog')).toContainText('Solicitud aprobada.');
    await login(supportPage, 'IT_SUPPORT'); await supportPage.goto(`/solicitudes?requestId=${id}`); let dialog = supportPage.getByRole('dialog'); await expect(dialog.getByRole('button', { name: 'Aprobar solicitud', exact: true })).toHaveCount(0);
    await dialog.getByRole('combobox', { name: 'Responsable de atención', exact: true }).selectOption(users.IT_SUPPORT.id); await dialog.getByRole('button', { name: 'Asignar responsable', exact: true }).click(); await expect(dialog).toContainText('Responsable actualizado.');
    await dialog.getByRole('button', { name: 'Iniciar atención', exact: true }).click(); await expect(dialog.getByRole('button', { name: 'Esperar respuesta del usuario', exact: true })).toBeVisible(); await dialog.getByRole('button', { name: 'Esperar respuesta del usuario', exact: true }).click(); await expect(dialog).toContainText('Esperando al usuario');
    await employeePage.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click(); await employeePage.getByLabel('Nuevo comentario').fill(`Respuesta empleado ${suffix}`); await employeePage.getByRole('button', { name: 'Enviar comentario', exact: true }).click(); await expect(employeePage.getByRole('region', { name: 'Comentarios de la solicitud' })).toContainText(`Respuesta empleado ${suffix}`);
    await dialog.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click(); await expect(dialog.getByRole('region', { name: 'Comentarios de la solicitud' })).toContainText(users.EMPLOYEE.fullName);
    await dialog.getByRole('button', { name: 'Iniciar atención', exact: true }).click(); await dialog.getByRole('button', { name: 'Resolver solicitud', exact: true }).click(); await dialog.getByRole('button', { name: 'Reabrir solicitud', exact: true }).click(); await dialog.getByRole('button', { name: 'Resolver solicitud', exact: true }).click(); await dialog.getByRole('button', { name: 'Cerrar solicitud', exact: true }).click();
    await expect(dialog.getByLabel('Nuevo comentario')).toHaveCount(0); await expect(dialog.getByRole('button', { name: 'Reabrir solicitud', exact: true })).toHaveCount(0); await expect(dialog).toContainText('Cerrada');
    await expect(admin.request(`/requests/${id}/comments`, { method: 'POST', body: JSON.stringify({ body: 'No permitido tras cierre' }) })).rejects.toMatchObject({ status: 409 }); await expect(admin.request(`/requests/${id}/status`, { method: 'PUT', body: JSON.stringify({ status: 'IN_PROGRESS' }) })).rejects.toMatchObject({ status: 409 });
    const personal = testClient(env.base); await personal.login(users.EMPLOYEE.email, password); try { const detail = await personal.request<RequestDetail>(`/me/requests/${id}`); expect(detail.status).toBe('CLOSED'); expect(detail.requestedItems[0].quantity).toBe(2); } finally { await personal.logout(); }
    await supportPage.reload(); await expect(supportPage.getByRole('dialog')).toContainText('Cerrada'); await expect(supportPage.getByRole('region', { name: 'Historial de la solicitud' })).toContainText('Estado actualizado');
  } finally { await admin.logout(); await employeeContext.close(); await managerContext.close(); await supportContext.close(); }
});

test('asset change requires visible assets and rejection reason while support and access need no manager', async ({ browser }) => {
  const employeeContext = await browser.newContext(); const managerContext = await browser.newContext(); const plainContext = await browser.newContext();
  const page = await employeeContext.newPage(); const manager = await managerContext.newPage(); const plain = await plainContext.newPage();
  try {
    await login(page, 'EMPLOYEE'); let form = await startForm(page, 'ASSET_CHANGE', `Cambio UI ${suffix}`); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click(); await expect(form.getByRole('alert')).toContainText('al menos un activo'); await expect(form.getByRole('checkbox', { name: new RegExp(otherAsset.code) })).toHaveCount(0); await form.getByRole('checkbox', { name: new RegExp(ownAsset.code) }).check(); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click(); const id = await detailId(page); await expect(page.getByRole('region', { name: 'Activos relacionados' })).toContainText(ownAsset.code);
    await login(manager, 'MANAGER'); await manager.goto(`/solicitudes?requestId=${id}`); await manager.getByRole('button', { name: 'Rechazar solicitud', exact: true }).click(); await expect(manager.getByRole('alert')).toContainText('motivo'); await manager.getByLabel('Motivo de la decisión').fill(`Rechazo fundamentado ${suffix}`); await manager.getByRole('button', { name: 'Rechazar solicitud', exact: true }).click(); await expect(manager.getByRole('dialog')).toContainText(`Motivo del rechazo: Rechazo fundamentado ${suffix}`); await expect(manager.getByLabel('Nuevo comentario')).toHaveCount(0);
    await login(plain, 'NO_MANAGER'); form = await startForm(plain, 'ACCESS_REQUEST', `Acceso UI ${suffix}`); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click(); await detailId(plain); await expect(plain.getByRole('dialog')).toContainText('Recibida'); await plain.getByRole('button', { name: 'Cancelar solicitud', exact: true }).click(); await expect(plain.getByRole('dialog')).toContainText('Cancelada');
    form = await startForm(plain, 'SUPPORT', `Soporte sin manager ${suffix}`); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click(); await detailId(plain); await expect(plain.getByRole('dialog')).toContainText('Recibida');
    form = await startForm(plain, 'NEW_ASSET', `Equipo sin manager ${suffix}`); await form.getByRole('combobox', { name: 'Categoría del artículo 1', exact: true }).selectOption(category.id); await form.getByLabel('Descripción del artículo 1', { exact: true }).fill('Equipo requerido'); await form.getByRole('button', { name: 'Crear solicitud', exact: true }).click(); await expect(form.getByRole('alert')).toContainText('responsable');
  } finally { await employeeContext.close(); await managerContext.close(); await plainContext.close(); }
});

test('resource scope stale decisions uncertain comments and paginated history are enforced', async ({ browser }, info) => {
  const env = testEnvironment(); const managerContext = await browser.newContext(); const adminContext = await browser.newContext(); const manager = await managerContext.newPage(); const page = await adminContext.newPage();
  const employee = testClient(env.base); await employee.login(users.EMPLOYEE.email, password);
  try {
    await login(manager, 'MANAGER'); await manager.goto(`/solicitudes?requestId=${race.id}`); await expect(manager.getByRole('button', { name: 'Aprobar solicitud', exact: true })).toBeVisible(); await employee.request(`/requests/${race.id}/cancel`, { method: 'POST' }); await manager.getByRole('button', { name: 'Aprobar solicitud', exact: true }).click(); await expect(manager.getByRole('alert')).toContainText('pendiente de aprobación'); await manager.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click(); await expect(manager.getByRole('dialog')).toContainText('Cancelada'); await expect(manager.getByRole('button', { name: 'Aprobar solicitud', exact: true })).toHaveCount(0);
    await manager.goto(`/solicitudes?requestId=${selfApproval.id}`); await expect(manager.getByRole('button', { name: 'Aprobar solicitud', exact: true })).toHaveCount(0);
    await expect(employee.request('/requests', { method: 'POST', body: JSON.stringify({ type: 'ASSET_CHANGE', title: 'Manipulación de activo ajeno', description: 'Prueba de alcance', assetIds: [otherAsset.id] }) })).rejects.toMatchObject({ status: 404 });
    for (const key of ['HR', 'OTHER_MANAGER', 'OTHER']) {
      const outsider = testClient(env.base); await outsider.login(users[key].email, password);
      try { for (const path of [`/requests/${timeline.id}`, `/requests/${timeline.id}/comments`]) await expect(outsider.request(path)).rejects.toMatchObject({ status: 404 }); await expect(outsider.request(`/requests/${timeline.id}/comments`, { method: 'POST', body: JSON.stringify({ body: 'No autorizado' }) })).rejects.toMatchObject({ status: 404 }); } finally { await outsider.logout(); }
    }
    await expect(employee.request(`/requests/${timeline.id}/assignee`, { method: 'PUT', body: JSON.stringify({ assignedToId: users.IT_SUPPORT.id }) })).rejects.toMatchObject({ status: 403 }); await expect(employee.request(`/requests/${timeline.id}/history`)).rejects.toMatchObject({ status: 403 });
    await login(page, 'ADMIN'); await page.goto(`/solicitudes?requestId=${timeline.id}`); await expect(page.getByRole('button', { name: 'Cancelar solicitud', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Últimos comentarios', exact: true }).click(); await expect(page.getByText('Página de comentarios 3', { exact: true })).toBeVisible(); await expect(page.getByRole('region', { name: 'Comentarios de la solicitud' })).toContainText(`Comentario 20 ${suffix}`);
    let writes = 0;
    await page.route(`**/api/v1/requests/${timeline.id}/comments`, async route => { if (route.request().method() !== 'POST') return route.continue(); writes++; await route.fetch(); await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Fallo de prueba' }) }); });
    await page.getByLabel('Nuevo comentario').fill(`Mensaje confirmado en servidor ${suffix}`); await page.getByRole('button', { name: 'Enviar comentario', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('No pudimos confirmar'); expect(writes).toBe(1);
    await page.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click(); await expect(page.getByRole('region', { name: 'Comentarios de la solicitud' })).toContainText(`Mensaje confirmado en servidor ${suffix}`);
    const comments = await employee.request<Page<{ body: string }>>(`/requests/${timeline.id}/comments?size=100`); expect(comments.items.filter(item => item.body === `Mensaje confirmado en servidor ${suffix}`)).toHaveLength(1);
    await page.getByRole('button', { name: 'Cerrar detalle', exact: true }).click(); await page.getByRole('searchbox', { name: 'Buscar solicitudes' }).fill(`Listado solicitudes ${suffix}`); await expect(page.getByText('21 solicitudes encontradas', { exact: true })).toBeVisible(); await page.getByRole('combobox', { name: 'Filtrar por prioridad', exact: true }).selectOption('LOW'); await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible(); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: info.outputPath('solicitudes-mobile.png'), fullPage: true, animations: 'disabled' });
  } finally { await employee.logout(); await managerContext.close(); await adminContext.close(); }
});

test('support pauses existing requests for manager approval and follows approval or terminal rejection', async ({ browser }) => {
  await withFixtureAdmin(async admin => {
    for (const [key, role] of [['APPROVAL_MANAGER', 'MANAGER'], ['APPROVAL_SUPPORT', 'IT_SUPPORT'], ['APPROVAL_EMPLOYEE', 'EMPLOYEE']]) {
      users[key] = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: `Aprobación ${suffix}`, lastName: role.replaceAll("_", " "), email: `approval-${role.toLowerCase()}-${suffix}@example.invalid`, password, role, managerId: role === 'EMPLOYEE' ? users.APPROVAL_MANAGER.id : null }) });
    }
  });
  const supportContext = await browser.newContext(); const managerContext = await browser.newContext();
  const support = await supportContext.newPage(); const manager = await managerContext.newPage();
  const employee = testClient(testEnvironment().base); await employee.login(users.APPROVAL_EMPLOYEE.email, password);
  try {
    await login(support, 'APPROVAL_SUPPORT'); await login(manager, 'APPROVAL_MANAGER');
    for (const approved of [true, false]) {
      const item = await employee.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type: approved ? 'SUPPORT' : 'ACCESS_REQUEST', title: `Autorización adicional ${approved} ${suffix}`, description: 'Acceso que requiere revisión del Manager' }) });
      await support.goto(`/solicitudes?requestId=${item.id}`);
      await support.getByLabel('Motivo de aprobación requerida', { exact: true }).fill('Acceso sensible, revisar autorización');
      await support.getByRole('button', { name: 'Solicitar aprobación', exact: true }).click();
      await expect(support.getByRole('dialog')).toContainText('Esperando la decisión del Manager');
      await expect(support.getByRole('button', { name: 'Iniciar atención', exact: true })).toHaveCount(0);
      await manager.goto(`/solicitudes?requestId=${item.id}`);
      if (approved) await manager.getByRole('button', { name: 'Aprobar solicitud', exact: true }).click();
      else {
        await manager.getByLabel('Motivo de la decisión', { exact: true }).fill('No autorizado por el Manager');
        await manager.getByRole('button', { name: 'Rechazar solicitud', exact: true }).click();
      }
      await expect(manager.getByRole('dialog')).toContainText(approved ? 'Solicitud aprobada.' : 'Solicitud rechazada.');
      await support.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click();
      if (approved) {
        for (const label of ['Iniciar atención', 'Resolver solicitud', 'Cerrar solicitud']) {
          await support.getByRole('button', { name: label, exact: true }).click();
        }
        await expect(support.getByRole('dialog')).toContainText('Cerrada');
      } else {
        await expect(support.getByRole('dialog')).toContainText('Motivo del rechazo: No autorizado por el Manager');
        await expect(support.getByRole('button', { name: 'Resolver solicitud', exact: true })).toHaveCount(0);
      }
      const current = await employee.request<RequestDetail>(`/requests/${item.id}`);
      expect(current.status).toBe(approved ? 'CLOSED' : 'REJECTED');
    }
  } finally { await employee.logout(); await supportContext.close(); await managerContext.close(); }
});
