import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  ApiClient,
  ApiError,
  type StoredSession,
  type Vault,
} from "../src/api/client.ts";
import type {
  Page,
  PersonalAsset,
  PersonalRequest,
  Notification,
  Profile,
  RequestComment,
  Tokens,
} from "../src/api/contracts.ts";

const base = process.env.TRACKIT_TEST_API_URL;
test(
  "mobile client against isolated Spring API and PostgreSQL: identity, personal scope, pagination, requests, reading, rotation and revocation",
  { skip: !base },
  async () => {
    assert.equal(
      process.env.TRACKIT_TEST_ISOLATED,
      "true",
      "Use only an isolated disposable API",
    );
    assert.equal(new URL(base!).hostname, "127.0.0.1");
    const call = async <T>(
      path: string,
      body: unknown,
      token?: string,
      method = "POST",
    ): Promise<T> => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const failure = await response.json();
        assert.fail(
          `${method} ${path}: ${response.status} ${failure.code} ${JSON.stringify(failure.fields ?? {})}`,
        );
      }
      return response.status === 204
        ? (undefined as T)
        : ((await response.json()) as T);
    };
    const admin = await call<Tokens>("/auth/login", {
      email: process.env.TRACKIT_TEST_ADMIN_EMAIL,
      password: process.env.TRACKIT_TEST_ADMIN_PASSWORD,
      clientType: "MOBILE",
    });
    const clients: ApiClient[] = [];
    try {
      const password = `A!9${randomUUID()}`;
      const users = [];
      for (const firstName of ["Alpha", "Beta"])
        users.push(
          await call<{ id: string; email: string; location: { id: string } }>(
            "/users",
            {
              firstName,
              lastName: "Integration",
              email: `${randomUUID()}@example.invalid`,
              password,
              role: "EMPLOYEE",
              location: {
                country: "Argentina",
                province: "Test",
                city: "Test",
                address: "Test",
                name: "Integration",
              },
            },
            admin.accessToken,
          ),
        );
      const stores: { value: StoredSession | null }[] = [];
      for (const user of users) {
        const store: { value: StoredSession | null } = { value: null };
        const vault: Vault = {
          read: async () => store.value,
          write: async (value) => {
            store.value = value;
          },
          clear: async () => {
            store.value = null;
          },
        };
        const client = new ApiClient(base!, vault);
        clients.push(client);
        stores.push(store);
        await client.login(user.email, password);
        const profile = await client.request<Profile>("/me");
        assert.equal(profile.id, user.id);
        assert.deepEqual(profile.roles, ["EMPLOYEE"]);
      }
      const category = await call<{ id: string }>(
        "/asset-categories",
        { name: `Integration ${randomUUID().slice(0, 8)}` },
        admin.accessToken,
      );
      for (let i = 0; i < 2; i++) {
        const asset = await call<{ id: string }>(
          "/assets",
          {
            name: `Test equipment ${i}`,
            model: "Integration",
            categoryId: category.id,
            condition: "GOOD",
            status: "ACTIVE",
            locationId: users[0].location.id,
          },
          admin.accessToken,
        );
        await call(
          "/assignments",
          { assetId: asset.id, userId: users[0].id },
          admin.accessToken,
        );
      }
      const page =
        await clients[0].request<Page<PersonalAsset>>("/me/assets?size=1");
      assert.equal(page.totalElements, 2);
      assert.equal(page.items.length, 1);
      assert.equal(page.totalPages, 2);
      assert.equal(
        (
          await clients[0].request<PersonalAsset>(
            `/me/assets/${page.items[0].id}`,
          )
        ).code,
        page.items[0].code,
      );
      const otherAssets =
        await clients[1].request<Page<PersonalAsset>>("/me/assets");
      assert.equal(otherAssets.totalElements, 0);
      await assert.rejects(
        clients[1].request(`/me/assets/${page.items[0].id}`),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      const ownRequest = await clients[0].request<
        PersonalRequest & { requesterId: string }
      >("/me/requests", {
        method: "POST",
        body: JSON.stringify({
          type: "SUPPORT",
          title: "Mi computadora se rompió",
          description: "Solicitud creada desde mobile",
          assetIds: [page.items[0].id],
        }),
      });
      assert.equal(ownRequest.requesterId, users[0].id);
      assert.equal(ownRequest.status, "SUBMITTED");
      await assert.rejects(
        clients[1].request("/me/requests", {
          method: "POST",
          body: JSON.stringify({
            type: "SUPPORT",
            title: "Ajeno",
            description: "No permitido",
            assetIds: [page.items[0].id],
          }),
        }),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      const catalog = await clients[0].request<
        Page<{ id: string; name: string }>
      >("/me/requests/item-categories");
      assert.ok(catalog.items.some((item) => item.id === category.id));
      const message = await clients[0].request<RequestComment>(
        `/me/requests/${ownRequest!.id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({ body: "Mensaje desde mobile" }),
        },
      );
      assert.equal(message.authorId, users[0].id);
      await assert.rejects(
        clients[1].request(`/me/requests/${ownRequest!.id}/comments`, {
          method: "POST",
          body: JSON.stringify({ body: "Ajeno" }),
        }),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      const requests =
        await clients[0].request<Page<PersonalRequest>>("/me/requests");
      assert.equal(requests.totalElements, 1);
      assert.equal(requests.items[0].type, "SUPPORT");
      assert.equal(
        (
          await clients[0].request<PersonalRequest>(
            `/me/requests/${ownRequest!.id}`,
          )
        ).id,
        ownRequest!.id,
      );
      await assert.rejects(
        clients[1].request(`/me/requests/${ownRequest!.id}`),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      await assert.rejects(
        clients[1].request(`/me/requests/${ownRequest!.id}/comments`),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      const notifications =
        await clients[0].request<Page<Notification>>("/me/notifications");
      assert.ok(notifications.totalElements > 0);
      const notification = notifications.items[0];
      await assert.rejects(
        clients[1].request(`/me/notifications/${notification.id}`),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 404,
      );
      const read = await clients[0].request<Notification>(
        `/me/notifications/${notification.id}/read`,
        { method: "PUT", body: JSON.stringify({ read: true }) },
      );
      assert.ok(read.readAt);
      await clients[0].request("/me/notifications/read-all", {
        method: "POST",
      });
      assert.equal(
        (
          await clients[0].request<{ count: number }>(
            "/me/notifications/unread-count",
          )
        ).count,
        0,
      );
      const previous = stores[0].value!.refreshToken;
      const restored = new ApiClient(base!, {
        read: async () => stores[0].value,
        write: async (value) => {
          stores[0].value = value;
        },
        clear: async () => {
          stores[0].value = null;
        },
      });
      clients.push(restored);
      await restored.restore();
      assert.notEqual(stores[0].value!.refreshToken, previous);
      assert.equal((await restored.request<Profile>("/me")).id, users[0].id);
      const sessions = await restored.request<{ id: string }[]>("/me/sessions");
      assert.ok(sessions.length > 0);
      await restored.logout();
      assert.equal(stores[0].value, null);
      await assert.rejects(
        clients[0].request("/me"),
        (failure: unknown) =>
          failure instanceof ApiError && failure.status === 401,
      );
    } finally {
      await Promise.all(
        clients.map((client) => client.logout().catch(() => false)),
      );
      await call("/auth/logout", { refreshToken: admin.refreshToken });
    }
  },
);
