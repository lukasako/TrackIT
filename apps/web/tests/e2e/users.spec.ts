import { test, expect, type Page as BrowserPage } from "@playwright/test";
import { withFixtureAdmin } from "../testApi";
import type { ApiUser } from "../../src/features/users/api";
const password = "Browser-Only42!";
const accounts: Record<string, ApiUser> = {};

test.beforeAll(async () => withFixtureAdmin(async (admin) => {
  const suffix = crypto.randomUUID().slice(0, 8);
  async function create(key: string, role: string, managerId?: string) {
    accounts[key] = await admin.request<ApiUser>("/users", {
      method: "POST",
      body: JSON.stringify({
        firstName: key,
        lastName: "Browser",
        email: `${key.toLowerCase()}-${suffix}@example.invalid`,
        password,
        role,
        managerId,
      }),
    });
  }
    await create("Console", "ADMIN");
    await create("Tabs", "ADMIN");
    await create("Manager", "MANAGER");
    await create("OtherManager", "MANAGER");
    await create("Team", "EMPLOYEE", accounts.Manager.id);
    await create("OtherTeam", "EMPLOYEE", accounts.OtherManager.id);
    await create("HR", "HR");
    await create("Support", "IT_SUPPORT");
    await create("Password", "EMPLOYEE");
    await create("HrTarget", "EMPLOYEE");
}));
async function login(page: BrowserPage, account: ApiUser, secret = password) {
  await page.goto("/iniciar-sesion");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill(account.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(secret);
  await page
    .getByRole("button", { name: "Ingresar a Track IT", exact: true })
    .click();
  await expect(page).toHaveURL(
    account.role === "EMPLOYEE" ? /\/configuracion$/ : /\/$/,
  );
  if (account.role !== "EMPLOYEE") await page.goto("/usuarios");
}

test("admin creates edits changes role and inactivates a persisted user", async ({
  page,
  context,
}, info) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      "track-it-users-demo-v1",
      JSON.stringify([{ id: "obsolete-record" }]),
    );
    sessionStorage.setItem("track-it-demo-account-id", "obsolete-account");
  });
  await login(page, accounts.Console);
  await expect(
    page.getByRole("heading", { name: "Usuarios y roles" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const form = page.getByRole("dialog", { name: "Nuevo usuario" });
  const email = `created-${crypto.randomUUID()}@example.invalid`;
  await form.getByLabel("Nombre", { exact: true }).fill("BrowserCreated");
  await form.getByLabel("Apellido", { exact: true }).fill("Persisted");
  await form.getByLabel("Correo electrónico", { exact: true }).fill(email);
  await form.getByLabel("Contraseña inicial").fill(password);
  await form
    .getByRole("button", { name: "Crear usuario", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Usuario creado" }),
  ).toBeVisible();
  await page.getByLabel("Buscar usuarios").fill(email);
  const row = page.getByRole("row").filter({ hasText: email });
  await row.getByRole("button", { name: "Editar", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Editar usuario" });
  await edit.getByLabel("Nombre", { exact: true }).fill("UpdatedBrowser");
  await edit.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(row).toContainText("UpdatedBrowser");
  await row.getByRole("button", { name: "Cambiar rol" }).click();
  const role = page.getByRole("dialog", { name: "Cambiar rol", exact: true });
  await role.getByLabel("Nuevo rol").selectOption("HR");
  await role.getByRole("button", { name: "Cambiar rol", exact: true }).click();
  await expect(role).not.toBeVisible();
  await expect(row).toContainText("Recursos Humanos");
  await row.getByRole("button", { name: "Inactivar", exact: true }).click();
  const inactivation = page.getByRole("dialog", { name: "Inactivar usuario", exact: true });
  await expect(inactivation).toContainText("Los equipos siguen asignados");
  await expect(inactivation).toContainText("No tiene activos asignados.");
  await inactivation.getByRole("button", { name: "Confirmar inactivación", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Usuario inactivado", exact: true })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(row).toContainText("Inactivo");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Usuarios y roles" }),
  ).toBeVisible();
  await page.getByLabel("Buscar usuarios").fill(email);
  await expect(row).toContainText("UpdatedBrowser");
  await expect(row).toContainText("Inactivo");
  const cookie = (await context.cookies()).find(
    (cookie) => cookie.name === "trackit_refresh",
  );
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Strict");
  const storage = await page.evaluate(() => ({
    ...localStorage,
    ...sessionStorage,
  }));
  expect(Object.keys(storage)).not.toContain("track-it-demo-account-id");
  expect(Object.keys(storage)).not.toContain("track-it-users-demo-v1");
  expect(JSON.stringify(storage)).not.toMatch(
    /accessToken|refreshToken|track-it-users-demo|Browser-Only42/,
  );
  await expect(
    page.getByText("1 usuarios · Página 1 de 1", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("usuarios-escritorio.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("article").filter({ hasText: email }),
  ).toContainText("Inactivo");
  await page.screenshot({
    path: info.outputPath("usuarios-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await expect(page).toHaveURL(/iniciar-sesion/);
});

test("HR creates edits and inactivates an employee without role or password controls", async ({ page }) => {
  await login(page, accounts.HR);
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const createForm = page.getByRole("dialog", { name: "Nuevo usuario" });
  await expect(createForm.getByRole("radio", { name: "Administrador", exact: true })).toHaveCount(0);
  await expect(createForm.getByRole("radio", { name: "Soporte IT", exact: true })).toHaveCount(0);
  await expect(createForm.getByRole("radio", { name: "Recursos Humanos", exact: true })).toBeVisible();
  await expect(createForm.getByRole("radio", { name: "Manager", exact: true })).toBeVisible();
  const email = `hr-created-${crypto.randomUUID()}@example.invalid`;
  await createForm.getByLabel("Nombre", { exact: true }).fill("AltaRH");
  await createForm.getByLabel("Apellido", { exact: true }).fill("Usuario");
  await createForm.getByLabel("Correo electrónico", { exact: true }).fill(email);
  await createForm.getByLabel("Contraseña inicial").fill(password);
  await createForm.getByRole("button", { name: "Crear usuario", exact: true }).click();
  await expect(createForm).not.toBeVisible();
  await page.getByLabel("Buscar usuarios").fill(email);
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row.getByRole("button", { name: "Cambiar rol", exact: true })).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Restablecer contraseña" })).toHaveCount(0);
  await row.getByRole("button", { name: "Editar", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Editar usuario" });
  await form.getByLabel("Nombre", { exact: true }).fill("EditadoPorRH");
  await form.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(row).toContainText("EditadoPorRH");
  await row.getByRole("button", { name: "Inactivar", exact: true }).click();
  const inactivation = page.getByRole("dialog", { name: "Inactivar usuario", exact: true });
  await expect(inactivation).toContainText("Los equipos siguen asignados");
  await expect(inactivation).toContainText("No tiene activos asignados.");
  await inactivation.getByRole("button", { name: "Confirmar inactivación", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Usuario inactivado", exact: true })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(row).toContainText("Inactivo");
  await expect(row.getByRole("button", { name: "Reactivar", exact: true })).toBeDisabled();
  for (const target of [accounts.Console, accounts.Support]) {
    await page.getByLabel("Buscar usuarios").fill(target.email);
    const protectedRow = page.getByRole("row").filter({ hasText: target.email });
    await expect(protectedRow.getByRole("button", { name: "Editar", exact: true })).toHaveCount(0);
    await expect(protectedRow.getByRole("button", { name: "Inactivar", exact: true })).toHaveCount(0);
  }
});

test("HR has limited editing support cannot edit administrators and manager sees only direct team", async ({
  page,
}) => {
  for (const key of ["HR", "Support", "Manager", "Team"]) {
    await login(page, accounts[key]);
    if (key === "Team") {
      await page.goto("/usuarios");
      await expect(page).toHaveURL(/acceso-denegado/);
      await page.goto("/configuracion");
    } else {
      await expect(
        page.getByRole("heading", { name: "Usuarios y roles" }),
      ).toBeVisible();
      if (key === "Manager")
        await expect(
          page.getByRole("button", { name: "Nuevo usuario" }),
        ).toHaveCount(0);
      if (key === "Manager") {
        await expect(
          page.getByRole("row").filter({ hasText: accounts.Team.email }),
        ).toBeVisible();
        await expect(
          page.getByRole("row").filter({ hasText: accounts.OtherTeam.email }),
        ).toHaveCount(0);
      }
      if (key === "Support") {
        await page.getByLabel("Buscar usuarios").fill(accounts.Console.email);
        const row = page
          .getByRole("row")
          .filter({ hasText: accounts.Console.email });
        await expect(
          row.getByRole("button", { name: "Editar", exact: true }),
        ).toHaveCount(0);
        await expect(
          row.getByRole("button", { name: "Ver detalle" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Nuevo usuario" }).click();
        const form = page.getByRole("dialog", { name: "Nuevo usuario" });
        await expect(
          form.getByRole("radio", { name: "Administrador", exact: true }),
        ).toHaveCount(0);
        await expect(
          form.getByRole("radio", { name: "Soporte IT", exact: true }),
        ).toHaveCount(0);
        await form.getByRole("button", { name: "Cancelar" }).click();
      }
    }
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Cerrar sesión", exact: true })
      .click();
    await expect(page).toHaveURL(/iniciar-sesion/);
  }
});

test("logout invalidates other tabs and server errors expose retry without demo fallback", async ({
  page,
  context,
}) => {
  await login(page, accounts.Tabs);
  await expect(
    page.getByRole("heading", { name: "Usuarios y roles" }),
  ).toBeVisible();
  await page.route("**/api/v1/users?**", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        code: "INTERNAL_ERROR",
        message: "Internal details must stay hidden",
      }),
    }),
  );
  await page.getByLabel("Buscar usuarios").fill("failure");
  await expect(
    page
      .getByText("Ocurrió un problema en el servidor.", { exact: false })
      .first(),
  ).toBeVisible();
  await expect(page.getByText("Internal details must stay hidden")).toHaveCount(
    0,
  );
  await page.unroute("**/api/v1/users?**");
  await page
    .getByRole("button", { name: "Reintentar", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("No se encontraron usuarios", { exact: true }),
  ).toBeVisible();
  const second = await context.newPage();
  await second.goto("/usuarios");
  await expect(
    second.getByRole("heading", { name: "Usuarios y roles" }),
  ).toBeVisible();
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await expect(second).toHaveURL(/iniciar-sesion/);
});

test("password changes close the session and permit login only with the new password", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, accounts.Password);
  await expect(
    page.getByRole("heading", { name: "Configuración personal" }),
  ).toBeVisible();
  await page.getByLabel("Contraseña actual", { exact: true }).fill(password);
  await page
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("Changed-Browser42!");
  await page
    .getByLabel("Repetir nueva contraseña", { exact: true })
    .fill("Changed-Browser42!");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page).toHaveURL(/iniciar-sesion/);
  await login(page, accounts.Password, "Changed-Browser42!");
  await expect(
    page.getByRole("heading", { name: "Configuración personal" }),
  ).toBeVisible();
});

test('unknown and excluded module routes show not found and return to the authorized home', async ({ page }) => {
  await login(page, accounts.Console);
  for (const path of ['/pagina-inexistente', '/auditoria', '/reglas-alertas']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'No encontramos esta página', exact: true })).toBeVisible();
    await expect(page.getByText('Sección temporalmente no disponible', { exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Volver a mi inicio', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Resumen de operaciones', exact: true })).toBeVisible();
  }
  await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page).toHaveURL(/iniciar-sesion$/);
  await login(page, accounts.Team);
  await page.goto('/pagina-inexistente');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No encontramos esta página', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Volver a mi inicio', exact: true }).click();
  await expect(page).toHaveURL(/configuracion$/);
});

test('sidebar collapses with accessible links persists on reload and keeps the mobile drawer usable', async ({ page }, info) => {
  await login(page, accounts.Console);
  const navigation = page.locator('#main-navigation');
  await expect(navigation).toHaveCSS('width', '264px');
  const collapse = page.getByRole('button', { name: 'Contraer barra lateral', exact: true });
  await collapse.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Expandir barra lateral', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(navigation).toHaveCSS('width', '80px');
  await navigation.getByRole('link', { name: 'Activos', exact: true }).click();
  await expect(page).toHaveURL(/activos$/);
  await page.reload(); await expect(navigation).toHaveCSS('width', '80px');
  await page.screenshot({ path: info.outputPath('sidebar-contraida.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(navigation).toBeHidden();
  await page.getByRole('button', { name: 'Abrir menú de navegación', exact: true }).click();
  await expect(navigation).toBeVisible(); await expect(navigation).toHaveCSS('width', '264px');
  await navigation.getByRole('link', { name: 'Solicitudes', exact: true }).click();
  await expect(page).toHaveURL(/solicitudes$/); await expect(navigation).toBeHidden();
  await page.getByRole('button', { name: 'Abrir menú de navegación', exact: true }).click();
  await page.keyboard.press('Escape'); await expect(navigation).toBeHidden();
  await expect(page.getByRole('button', { name: 'Abrir menú de navegación', exact: true })).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Expandir barra lateral', exact: true }).click();
  await expect(navigation).toHaveCSS('width', '264px');
});

test("administrative recovery requires operator password and fails safely without SMTP", async ({
  page,
  browser,
}, info) => {
  let target!: ApiUser;
  await withFixtureAdmin(async (admin) => {
    target = await admin.request<ApiUser>("/users", {
      method: "POST",
      body: JSON.stringify({
        firstName: "Reset",
        lastName: "Browser",
        email: `reset-${crypto.randomUUID()}@example.invalid`,
        password,
        role: "EMPLOYEE",
      }),
    });
  });
  const employeeContext = await browser.newContext();
  try {
    const employeePage = await employeeContext.newPage();
    await login(employeePage, target);
    await login(page, accounts.Console);
    for (const protectedAccount of [accounts.Tabs, accounts.Console]) {
      await page.getByLabel("Buscar usuarios").fill(protectedAccount.email);
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: protectedAccount.email })
          .getByRole("button", { name: "Restablecer contraseña", exact: true }),
      ).toHaveCount(0);
    }
    await page.getByLabel("Buscar usuarios").fill(target.email);
    await page
      .getByRole("row")
      .filter({ hasText: target.email })
      .getByRole("button", { name: "Restablecer contraseña", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Restablecer contraseña",
      exact: true,
    });
    await expect(dialog).toContainText(target.email);
    await expect(
      dialog.getByLabel("Nueva contraseña", { exact: true }),
    ).toHaveCount(0);
    await dialog
      .getByLabel("Tu contraseña actual", { exact: true })
      .fill("Incorrect-Operator42!");
    await dialog
      .getByRole("button", {
        name: "Enviar enlace de recuperación",
        exact: true,
      })
      .click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(
      dialog.getByLabel("Tu contraseña actual", { exact: true }),
    ).toHaveValue("");
    await dialog
      .getByLabel("Tu contraseña actual", { exact: true })
      .fill(password);
    await dialog
      .getByRole("button", {
        name: "Enviar enlace de recuperación",
        exact: true,
      })
      .click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await page.screenshot({
      path: info.outputPath("recuperacion-segura.png"),
      fullPage: true,
    });
    await employeePage.reload();
    await expect(employeePage).not.toHaveURL(/iniciar-sesion$/);
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    const loggedOut = page.waitForResponse(response => response.url().endsWith('/auth/logout') && response.status() === 204);
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Cerrar sesión", exact: true })
      .click();
    await loggedOut;
    await expect(page).toHaveURL(/iniciar-sesion$/);
    await login(page, accounts.Support);
    for (const protectedAccount of [accounts.Console, accounts.Support]) {
      await page.getByLabel("Buscar usuarios").fill(protectedAccount.email);
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: protectedAccount.email })
          .getByRole("button", { name: "Restablecer contraseña", exact: true }),
      ).toHaveCount(0);
    }
    await page.getByLabel("Buscar usuarios").fill(target.email);
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole("article")
      .filter({ hasText: target.email })
      .getByRole("button", { name: "Restablecer contraseña", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Tu contraseña actual",
    );
    await page.screenshot({
      path: info.outputPath("recuperacion-segura-mobile.png"),
      fullPage: true,
    });
    await page.goto("/restablecer-contrasena");
    await expect(page.getByRole("alert")).toContainText(
      "El enlace no está disponible",
    );
    await page.goto("/restablecer-contrasena#token=" + "a".repeat(43));
    await page
      .getByLabel("Nueva contraseña", { exact: true })
      .fill("Recovery-Browser42!");
    await page
      .getByLabel("Repetir nueva contraseña", { exact: true })
      .fill("Mismatch-Browser42!");
    await page
      .getByRole("button", { name: "Guardar nueva contraseña" })
      .click();
    await expect(page.getByRole("alert")).toContainText(
      "Las contraseñas no coinciden",
    );
    await page
      .getByLabel("Repetir nueva contraseña", { exact: true })
      .fill("Recovery-Browser42!");
    await page
      .getByRole("button", { name: "Guardar nueva contraseña" })
      .click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    const storage = await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    );
    expect(storage).not.toContain("Recovery-Browser42!");
  } finally {
    await employeeContext.close();
  }
});

test('inactivation lists assigned assets and retains them until a later physical return', async ({ page }, info) => {
  let target!: ApiUser;
  let asset!: { id: string; code: string };
  let assignment!: { id: string };
  await withFixtureAdmin(async admin => {
    target = await admin.request<ApiUser>('/users', { method: 'POST', body: JSON.stringify({ firstName: 'Pendiente', lastName: 'Devolución', email: `pending-${crypto.randomUUID()}@example.invalid`, password, role: 'EMPLOYEE', location: { name: 'Oficina', country: 'Argentina', province: 'Buenos Aires', city: 'Test', address: 'Test' } }) });
    const category = await admin.request<{ id: string }>('/asset-categories', { method: 'POST', body: JSON.stringify({ name: `Devolución ${crypto.randomUUID().slice(0, 8)}` }) });
    asset = await admin.request('/assets', { method: 'POST', body: JSON.stringify({ name: 'Notebook pendiente', model: 'Modelo visible', serialNumber: `SER-${crypto.randomUUID()}`, categoryId: category.id, locationId: target.location!.id, status: 'ACTIVE', condition: 'GOOD' }) });
    assignment = await admin.request('/assignments', { method: 'POST', body: JSON.stringify({ assetId: asset.id, userId: target.id }) });
  });
  await login(page, accounts.HR);
  await page.getByLabel('Buscar usuarios').fill(target.email);
  const row = page.getByRole('row').filter({ hasText: target.email });
  await row.getByRole('button', { name: 'Inactivar', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Inactivar usuario', exact: true });
  await expect(dialog).toContainText(asset.code);
  await expect(dialog).toContainText('Modelo visible');
  await expect(dialog).toContainText('SER-');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(row).toContainText('Activo');
  await row.getByRole('button', { name: 'Inactivar', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Inactivar usuario', exact: true });
  await expect(dialog).toContainText(asset.code);
  await dialog.getByRole('button', { name: 'Confirmar inactivación', exact: true }).click();
  const completed = page.getByRole('dialog', { name: 'Usuario inactivado', exact: true });
  await expect(completed).toContainText(asset.code);
  await page.screenshot({ path: info.outputPath('inactivacion-con-activos.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(completed.getByRole('button', { name: 'Cerrar', exact: true })).toBeInViewport();
  await page.screenshot({ path: info.outputPath('inactivacion-con-activos-mobile.png'), fullPage: true });
  await completed.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await withFixtureAdmin(async admin => {
    const current = await admin.request<{ status: string; userId: string }>(`/assignments/${assignment.id}`);
    expect(current.status).toBe('ACTIVE'); expect(current.userId).toBe(target.id);
    const returned = await admin.request<{ status: string }>(`/assignments/${assignment.id}/return`, { method: 'POST', body: JSON.stringify({ returnedCondition: 'GOOD' }) });
    expect(returned.status).toBe('RETURNED');
  });
});

test('personal names reject numbers and symbols in creation and editing with a clear message', async ({ page }) => {
  await login(page, accounts.Console);
  await page.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  let form = page.getByRole('dialog', { name: 'Nuevo usuario', exact: true });
  const email = `names-${crypto.randomUUID()}@example.invalid`;
  await form.getByLabel('Nombre', { exact: true }).fill('Lucas2');
  await form.getByLabel('Apellido', { exact: true }).fill('Muñoz');
  await form.getByLabel('Correo electrónico', { exact: true }).fill(email);
  await form.getByLabel('Contraseña inicial').fill(password);
  await form.getByRole('radio', { name: 'Empleado', exact: true }).check();
  await expect(form.getByLabel('Nombre', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(form.locator('#firstName-guidance')).toContainText('sin números ni símbolos');
  await form.getByRole('button', { name: 'Crear usuario', exact: true }).click();
  await expect(form).toBeVisible();
  await expect(form.getByRole('alert').filter({ hasText: 'Nombre y apellido:' })).toBeVisible();
  await form.getByLabel('Nombre', { exact: true }).fill('María José');
  await form.getByRole('button', { name: 'Crear usuario', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.getByLabel('Buscar usuarios').fill(email);
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('María José Muñoz');
  await row.getByRole('button', { name: 'Editar', exact: true }).click();
  form = page.getByRole('dialog', { name: 'Editar usuario', exact: true });
  await form.getByLabel('Apellido', { exact: true }).fill('Muñoz!');
  await form.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect(form).toBeVisible();
  await expect(form.locator('#lastName-guidance')).toContainText('sin números ni símbolos');
  await form.getByLabel('Apellido', { exact: true }).fill('Pérez García');
  await form.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect(form).not.toBeVisible();
  await expect(row).toContainText('María José Pérez García');
  await page.reload();
  await page.getByLabel('Buscar usuarios').fill(email);
  await expect(page.getByRole('row').filter({ hasText: email })).toContainText('María José Pérez García');
});
