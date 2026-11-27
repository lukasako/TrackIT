import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/api/client.ts";
import type { ApiUser, Page } from "../src/features/users/api.ts";
import { testClient, testEnvironment } from "./testApi.ts";

test(
  "real WEB transport persists users and enforces role and resource permissions",
  { skip: process.env.TRACKIT_TEST_ISOLATED !== "true" },
  async () => {
    const env = testEnvironment();
    const admin = testClient(env.base);
    const owner = await admin.login(env.email, env.password);
    const password = "Fixture-Only42!";
    const prefix = crypto.randomUUID().slice(0, 8).replace(/[0-9]/g, digit => String.fromCharCode(97 + Number(digit)));
    const clients = [admin];
    async function create(role: string, name: string, extra: object = {}) {
      return admin.request<ApiUser>("/users", {
        method: "POST",
        body: JSON.stringify({
          firstName: name,
          lastName: prefix,
          email: `${name.toLowerCase()}-${prefix}@example.invalid`,
          password,
          role,
          ...extra,
        }),
      });
    }
    async function login(user: ApiUser) {
      const api = testClient(env.base);
      clients.push(api);
      await api.login(user.email, password);
      return api;
    }
    try {
      const manager = await create("MANAGER", "Manager");
      const otherManager = await create("MANAGER", "OtherManager");
      const employee = await create("EMPLOYEE", "Employee", {
        managerId: manager.id,
        location: {
          country: "Argentina",
          province: "Prueba",
          city: "Prueba",
          address: "Dirección de prueba",
          latitude: -34,
          longitude: -58,
        },
      });
      const other = await create("EMPLOYEE", "OtherEmployee", {
        managerId: otherManager.id,
      });
      const hr = await create("HR", "HumanResources");
      const support = await create("IT_SUPPORT", "Support");
      const managerApi = await login(manager);
      const page = await managerApi.request<Page<ApiUser>>("/users?size=100");
      assert.deepEqual(
        new Set(page.items.map((item) => item.id)),
        new Set([manager.id, employee.id]),
      );
      await assert.rejects(
        managerApi.request(`/users/${other.id}`),
        (error: ApiError) => error.status === 404,
      );
      const hrApi = await login(hr);
      assert.ok(
        (await hrApi.request<Page<ApiUser>>("/users?size=100")).items.some(
          (item) => item.id === other.id,
        ),
      );
      await assert.rejects(
        hrApi.request("/users", {
          method: "POST",
          body: JSON.stringify({
            firstName: "Denied",
            lastName: prefix,
            email: `denied-${prefix}@example.invalid`,
            password,
            role: "ADMIN",
          }),
        }),
        (error: ApiError) => error.status === 403,
      );
      const supportApi = await login(support);
      await assert.rejects(
        supportApi.request(`/users/${owner.id}/role`, {
          method: "PUT",
          body: JSON.stringify({ role: "EMPLOYEE" }),
        }),
        (error: ApiError) => error.status === 403,
      );
      await assert.rejects(
        supportApi.request("/users", {
          method: "POST",
          body: JSON.stringify({
            firstName: "Denied",
            lastName: prefix,
            email: `admin-denied-${prefix}@example.invalid`,
            password,
            role: "ADMIN",
          }),
        }),
        (error: ApiError) => error.status === 403,
      );
      const employeeApi = await login(employee);
      assert.equal(
        (await employeeApi.request<{ id: string }>(`/me?userId=${other.id}`))
          .id,
        employee.id,
      );
      await assert.rejects(
        employeeApi.request("/users"),
        (error: ApiError) => error.status === 403,
      );
      const smallPage = await admin.request<Page<ApiUser>>("/users?size=1");
      assert.equal(smallPage.items.length, 1);
      assert.ok(smallPage.totalElements > 1);
      const updated = await admin.request<ApiUser>(`/users/${employee.id}`, {
        method: "PUT",
        body: JSON.stringify({
          firstName: "Updated",
          lastName: prefix,
          email: employee.email,
          managerId: manager.id,
          locationId: employee.location!.id,
        }),
      });
      assert.equal(updated.location!.id, employee.location!.id);
      assert.equal(updated.location!.latitude, -34);
      const found = await admin.request<Page<ApiUser>>(
        `/users?q=${encodeURIComponent(employee.email)}`,
      );
      assert.equal(
        found.items.find((item) => item.id === employee.id)?.firstName,
        "Updated",
      );
      await admin.request(`/users/${employee.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: "HR" }),
      });
      assert.ok(
        (await employeeApi.request<Page<ApiUser>>("/users?size=100"))
          .totalElements > 2,
      );
      await admin.request(`/users/${employee.id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: "INACTIVE" }),
      });
      await assert.rejects(
        employeeApi.request("/me"),
        (error: ApiError) => error.status === 401,
      );
      await admin.request(`/users/${employee.id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: "ACTIVE" }),
      });
      await assert.rejects(
        employeeApi.request("/me"),
        (error: ApiError) => error.status === 401,
      );
      await employeeApi.login(employee.email, password);
      await employeeApi.request("/me/password", {
        method: "PUT",
        body: JSON.stringify({
          currentPassword: password,
          newPassword: "Changed-Only42!",
        }),
      });
      await assert.rejects(
        employeeApi.request("/me"),
        (error: ApiError) => error.status === 401,
      );
      await employeeApi.login(employee.email, "Changed-Only42!");
      await employeeApi.logout();
      await assert.rejects(
        employeeApi.request("/me"),
        (error: ApiError) => error.status === 401,
      );
    } finally {
      await Promise.allSettled(clients.map((api) => api.logout()));
    }
  },
);
