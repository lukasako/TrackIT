import test from "node:test";
import assert from "node:assert/strict";
import { apiBase, ApiError, WebApi } from "../src/api/client.ts";
import {
  assignableRoles,
  canEditUser,
  passwordValid,
  canResetPassword,
  userInput,
  type ApiUser,
} from "../src/features/users/api.ts";
const profile = {
  id: "account-a",
  firstName: "Test",
  lastName: "Account",
  fullName: "Test Account",
  email: "test@example.invalid",
  department: null,
  phone: null,
  employeeId: null,
  position: null,
  managerId: null,
  locationId: null,
  roles: ["ADMIN"],
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const tokens = (accessToken = "first", expiresIn = 900) =>
  json({ accessToken, expiresIn, user: profile });
const base = "https://api.example.invalid/api/v1";

test("API configuration refuses insecure release URLs and embedded credentials", () => {
  assert.equal(
    apiBase("/api/v1", "http://localhost:5173", true),
    "http://localhost:5173/api/v1",
  );
  for (const url of [
    "http://public.invalid/api/v1",
    "https://user:secret@api.invalid/api/v1",
    "https://api.invalid/api/v1?q=secret",
    "https://api.invalid/api/v1#fragment",
    "https://api.invalid/wrong",
  ])
    assert.throws(() => apiBase(url, base, false));
});

test("login uses WEB cookies and CSRF headers without exposing refresh tokens to callers", async () => {
  let options: RequestInit = {};
  const api = new WebApi(base, (async (_, input) => {
    options = input!;
    return tokens();
  }) as typeof fetch);
  const user = await api.login(" USER@example.invalid ", "SecretOnly42!");
  assert.equal(user.id, profile.id);
  assert.equal(options.credentials, "include");
  assert.equal(new Headers(options.headers).get("X-Trackit-CSRF"), "1");
  assert.deepEqual(JSON.parse(options.body as string), {
    email: "user@example.invalid",
    password: "SecretOnly42!",
    clientType: "WEB",
  });
});

test("concurrent expiry performs one cookie refresh and retries only with the new access token", async () => {
  let refreshes = 0;
  const api = new WebApi(base, (async (url, options) => {
    if (String(url).endsWith("/login")) return tokens("first", 0);
    if (String(url).endsWith("/refresh")) {
      refreshes++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(options?.body, undefined);
      return tokens("second");
    }
    assert.equal(
      new Headers(options?.headers).get("Authorization"),
      "Bearer second",
    );
    return json({ id: profile.id });
  }) as typeof fetch);
  await api.login("test@example.invalid", "SecretOnly42!");
  await Promise.all([api.request("/me"), api.request("/users")]);
  assert.equal(refreshes, 1);
});

test("concurrent 401 responses share refresh without replaying single use cookies", async () => {
  let refreshes = 0;
  const api = new WebApi(base, (async (url, options) => {
    if (String(url).endsWith("/login")) return tokens();
    if (String(url).endsWith("/refresh")) {
      refreshes++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return tokens("second");
    }
    return new Headers(options?.headers).get("Authorization") === "Bearer first"
      ? json({ code: "UNAUTHENTICATED" }, 401)
      : json({ ok: true });
  }) as typeof fetch);
  await api.login("test@example.invalid", "SecretOnly42!");
  await Promise.all([api.request("/me"), api.request("/users")]);
  assert.equal(refreshes, 1);
});

test("restore is shared for StrictMode and expired cookies yield no authenticated user", async () => {
  let count = 0;
  const api = new WebApi(base, (async () => {
    count++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return json({ code: "UNAUTHENTICATED" }, 401);
  }) as typeof fetch);
  assert.deepEqual(await Promise.all([api.restore(), api.restore()]), [
    null,
    null,
  ]);
  assert.equal(count, 1);
});

test("late responses cannot return previous account data after logout", async () => {
  let finish!: (response: Response) => void;
  const api = new WebApi(base, (async (url) => {
    if (String(url).endsWith("/login")) return tokens();
    if (String(url).endsWith("/logout"))
      return new Response(null, { status: 204 });
    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  }) as typeof fetch);
  await api.login("test@example.invalid", "SecretOnly42!");
  const pending = api.request("/users");
  await api.logout();
  finish(json({ privateData: "old-user" }));
  await assert.rejects(
    pending,
    (error: ApiError) => error.code === "SESSION_CHANGED",
  );
  await assert.rejects(
    api.request("/users"),
    (error: ApiError) => error.status === 401,
  );
});

test("failed logout still clears the local account and signals other tabs", async () => {
  let broadcasts = 0;
  const api = new WebApi(
    base,
    (async (url) => {
      if (String(url).endsWith("/login")) return tokens();
      throw new TypeError("offline");
    }) as typeof fetch,
    (action) => action(),
    () => broadcasts++,
  );
  await api.login("test@example.invalid", "SecretOnly42!");
  await assert.rejects(api.logout());
  await assert.rejects(
    api.request("/me"),
    (error: ApiError) => error.status === 401,
  );
  assert.equal(broadcasts, 2);
});

test("network failures never retry mutations or uncertain refresh operations", async () => {
  let writes = 0,
    refreshes = 0;
  const api = new WebApi(base, (async (url) => {
    if (String(url).endsWith("/login")) return tokens();
    if (String(url).endsWith("/refresh")) {
      refreshes++;
      throw new TypeError("lost response");
    }
    writes++;
    throw new TypeError("offline");
  }) as typeof fetch);
  await api.login("test@example.invalid", "SecretOnly42!");
  await assert.rejects(api.request("/users", { method: "POST", body: "{}" }));
  assert.equal(writes, 1);
  await assert.rejects(api.restore());
  await assert.rejects(api.request("/users"));
  assert.equal(refreshes, 1);
});

test("support cannot grant protected roles or edit protected accounts", () => {
  assert.deepEqual(assignableRoles("IT_SUPPORT"), [
    "HR",
    "MANAGER",
    "EMPLOYEE",
  ]);
  assert.equal(canEditUser("IT_SUPPORT", "ADMIN"), false);
  assert.equal(canEditUser("IT_SUPPORT", "IT_SUPPORT"), false);
  assert.equal(canEditUser("ADMIN", "ADMIN"), true);
  assert.deepEqual(assignableRoles("HR"), ["HR", "MANAGER", "EMPLOYEE"]);
  assert.equal(passwordValid("StrongOnly42!"), true);
  assert.equal(passwordValid("weak"), false);
  assert.equal(passwordValid("StrongOnly42!" + "é".repeat(40)), false);
});

test("editing preserves location metadata and sends explicitly entered or cleared coordinates", () => {
  const location = {
    id: "location",
    name: "Domicilio",
    type: "HOME" as const,
    country: "Argentina",
    province: "Prueba",
    city: "Prueba",
    address: "Dirección de prueba",
    postalCode: "1000",
    latitude: -34,
    longitude: -58,
  };
  const current = {
    ...profile,
    role: "ADMIN",
    status: "ACTIVE",
    location,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  } as ApiUser;
  const values = {
    firstName: " New ",
    lastName: " Name ",
    fullName: "New Name",
    email: " TEST@example.invalid ",
    password: "",
    phone: "",
    employeeId: "id",
    department: "",
    position: "",
    managerId: "",
    roles: ["ADMIN" as const],
    ...location,
    latitude: "-34",
    longitude: "-58",
  };
  assert.equal(userInput(values, current).location?.latitude, -34);
  assert.equal(
    userInput({ ...values, address: "Otra dirección", latitude: "", longitude: "" }, current).location
      ?.latitude,
    null,
  );
  assert.equal(
    userInput(
      {
        ...values,
        address: "",
        country: "",
        city: "",
        province: "",
        postalCode: "",
      },
      current,
    ).location,
    null,
  );
  assert.equal(userInput(values, current).email, "test@example.invalid");
  assert.equal("password" in userInput(values, current), false);
  assert.equal("role" in userInput(values, current), false);
});

test('CSV downloads share authenticated refresh transport and refuse unexpected content', async () => {
  let refreshes = 0;
  let invalid = false;
  const api = new WebApi(base, (async (url, options) => {
    if (String(url).endsWith('/login')) return tokens('first', 0);
    if (String(url).endsWith('/refresh')) { refreshes++; return tokens('second'); }
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer second');
    assert.equal(options?.credentials, 'include');
    if (String(url).includes('/export')) {
      assert.equal(headers.get('Accept'), 'text/csv, application/json');
      return invalid ? json({ message: 'unexpected' }) : new Response('"Código"\r\n"AST-1"\r\n', { headers: { 'Content-Type': 'text/csv;charset=UTF-8' } });
    }
    return json({ id: profile.id });
  }) as typeof fetch);
  await api.login('test@example.invalid', 'SecretOnly42!');
  const [blob] = await Promise.all([api.downloadCsv('/reports/ASSETS/export'), api.request('/me')]);
  assert.match(await blob.text(), /AST-1/); assert.equal(refreshes, 1);
  invalid = true;
  await assert.rejects(api.downloadCsv('/reports/ASSETS/export'), { code: 'INVALID_DOWNLOAD' });
});

test('late downloads cannot survive a session change and failed exports are not retried', async () => {
  let resolve: (value: Response) => void = () => {};
  let calls = 0;
  let fail = false;
  const api = new WebApi(base, (async url => {
    if (String(url).endsWith('/login')) return tokens();
    calls++;
    if (fail) return json({ code: 'EXPORT_TOO_LARGE', message: 'Aplicá filtros.' }, 413);
    return new Promise<Response>(done => { resolve = done; });
  }) as typeof fetch);
  await api.login('test@example.invalid', 'SecretOnly42!');
  const pending = api.downloadCsv('/reports/ASSETS/export');
  api.clear(); resolve(new Response('csv', { headers: { 'Content-Type': 'text/csv' } }));
  await assert.rejects(pending, { code: 'SESSION_CHANGED' });
  await api.login('test@example.invalid', 'SecretOnly42!'); fail = true;
  await assert.rejects(api.downloadCsv('/reports/ASSETS/export'), { code: 'EXPORT_TOO_LARGE' });
  assert.equal(calls, 2);
});

test('multipart uploads let fetch set its boundary and workbook downloads retain authenticated content checks', async () => {
  const api = new WebApi(base, (async (url, options) => {
    if (String(url).endsWith('/login')) return tokens();
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer first'); assert.equal(headers.get('X-Trackit-CSRF'), '1');
    if (String(url).endsWith('/preview')) { assert.equal(headers.has('Content-Type'), false); assert.equal(options?.body instanceof FormData, true); return json({ id: 'batch' }); }
    assert.equal(headers.get('Accept'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json');
    return new Response(new Uint8Array([80, 75, 3, 4]), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } });
  }) as typeof fetch);
  await api.login('test@example.invalid', 'SecretOnly42!');
  const form = new FormData(); form.append('file', new Blob(['xlsx']), 'assets.xlsx');
  await api.request('/asset-imports/preview', { method: 'POST', body: form, headers: { 'Content-Type': 'application/json' } });
  assert.equal((await api.downloadWorkbook('/asset-imports/template')).size, 4);
});

test("password reset follows the full actor target matrix and only allows admin self reset", () => {
  const roles = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"] as const;
  for (const actor of roles) for (const target of roles) {
    const allowed = (actor === "ADMIN" && target !== "ADMIN") || (actor === "IT_SUPPORT" && ["HR", "MANAGER", "EMPLOYEE"].includes(target));
    assert.equal(canResetPassword(actor, "actor", target, "target"), allowed);
  }
  assert.equal(canResetPassword("ADMIN", "self", "ADMIN", "self"), false);
  assert.equal(canResetPassword("IT_SUPPORT", "self", "IT_SUPPORT", "self"), false);
});

test("HR edits non privileged accounts without role or password administration", () => {
  for (const role of ["HR", "MANAGER", "EMPLOYEE"] as const) {
    assert.equal(canEditUser("HR", role), true);
    assert.equal(canResetPassword("HR", "actor", role, "target"), false);
  }
  assert.equal(canEditUser("HR", "ADMIN"), false);
  assert.equal(canEditUser("HR", "IT_SUPPORT"), false);
  assert.deepEqual(assignableRoles("HR"), ["HR", "MANAGER", "EMPLOYEE"]);
});
