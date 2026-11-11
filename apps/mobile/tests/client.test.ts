import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiClient,
  ApiError,
  validateBaseUrl,
  type StoredSession,
  type Vault,
} from "../src/api/client.ts";
import type { Tokens } from "../src/api/contracts.ts";
const profile = {
  id: "user-a",
  firstName: "Test",
  lastName: "Account",
  fullName: "Test Account",
  email: "test@example.invalid",
  phone: null,
  employeeId: null,
  department: null,
  position: null,
  roles: ["EMPLOYEE"] as const,
};
const tokens = (number = 1): Tokens => ({
  accessToken: `access-${number}`,
  refreshToken: `refresh-${number}`,
  expiresIn: 900,
  user: { ...profile, roles: ["EMPLOYEE"] },
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
function memory(initial: StoredSession | null = null) {
  let value = initial;
  const vault: Vault = {
    read: async () => value,
    write: async (next) => {
      value = next;
    },
    clear: async () => {
      value = null;
    },
  };
  return { vault, value: () => value };
}
const base = "https://api.example.invalid/api/v1";
test("release rejects HTTP, credentials, query and incorrect API prefixes", () => {
  for (const value of [
    "http://api.example.invalid/api/v1",
    "https://name:secret@api.example.invalid/api/v1",
    `${base}?q=x`,
    "https://api.example.invalid",
  ])
    assert.throws(() => validateBaseUrl(value, false), ApiError);
  assert.equal(validateBaseUrl(`${base}/`, false), base);
  assert.equal(
    validateBaseUrl("http://localhost:8080/api/v1", true),
    "http://localhost:8080/api/v1",
  );
});
test("login uses MOBILE transport and persists only refresh token scoped to API", async () => {
  const store = memory();
  const client = new ApiClient(base, store.vault, async (_url, init) => {
    assert.deepEqual(JSON.parse(init!.body as string), {
      email: profile.email,
      password: "test-password",
      clientType: "MOBILE",
    });
    assert.equal(init!.credentials, "omit");
    return json(tokens());
  });
  await client.login(profile.email, "test-password");
  assert.deepEqual(store.value(), {
    refreshToken: "refresh-1",
    baseUrl: base,
    pending: false,
  });
});
test("concurrent expired requests rotate a single-use refresh token only once", async () => {
  const store = memory();
  let now = 0;
  let rotations = 0;
  const client = new ApiClient(
    base,
    store.vault,
    async (url, init) => {
      if (url.endsWith("/login")) return json(tokens());
      if (url.endsWith("/refresh")) {
        rotations++;
        assert.equal(store.value()?.pending, true);
        assert.equal(
          JSON.parse(init!.body as string).refreshToken,
          "refresh-1",
        );
        await new Promise((resolve) => setTimeout(resolve, 10));
        return json(tokens(2));
      }
      assert.equal(
        (init!.headers as Record<string, string>).Authorization,
        "Bearer access-2",
      );
      return json({ count: 3 });
    },
    () => now,
  );
  await client.login(profile.email, "test-password");
  now = 901000;
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      client.request("/me/notifications/unread-count"),
    ),
  );
  assert.equal(rotations, 1);
  assert.equal(results.length, 10);
  assert.equal(store.value()?.refreshToken, "refresh-2");
});
test("concurrent HTTP 401 responses share rotation without replaying the old refresh", async () => {
  const store = memory();
  let rotations = 0;
  const client = new ApiClient(base, store.vault, async (url, init) => {
    if (url.endsWith("/login")) return json(tokens());
    if (url.endsWith("/refresh")) {
      rotations++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return json(tokens(2));
    }
    if (
      (init!.headers as Record<string, string>).Authorization ===
      "Bearer access-1"
    )
      return json({ code: "UNAUTHENTICATED" }, 401);
    return json({ count: 1 });
  });
  await client.login(profile.email, "test-password");
  await Promise.all([
    client.request("/me"),
    client.request("/me/notifications/unread-count"),
  ]);
  assert.equal(rotations, 1);
});
test("interrupted rotation and API host changes never replay persisted refresh tokens", async () => {
  for (const stored of [
    { refreshToken: "old", baseUrl: base, pending: true },
    {
      refreshToken: "old",
      baseUrl: "https://other.invalid/api/v1",
      pending: false,
    },
  ]) {
    const store = memory(stored);
    let called = false;
    const client = new ApiClient(base, store.vault, async () => {
      called = true;
      return json({});
    });
    await client.restore();
    assert.equal(called, false);
    assert.equal(store.value(), null);
  }
});
test("uncertain refresh response clears local state and is never retried", async () => {
  const store = memory({ refreshToken: "old", baseUrl: base, pending: false });
  let called = 0;
  let current: unknown = "initial";
  const client = new ApiClient(base, store.vault, async () => {
    called++;
    throw new Error("private network diagnostics");
  });
  client.onSession((user) => {
    current = user;
  });
  await assert.rejects(
    client.restore(),
    (error: unknown) => error instanceof ApiError && error.code === "NETWORK",
  );
  assert.equal(called, 1);
  assert.equal(store.value(), null);
  assert.equal(current, null);
});
test("a late response cannot expose previous account data after logout", async () => {
  const store = memory();
  let resolveResponse!: (response: Response) => void;
  const client = new ApiClient(base, store.vault, async (url) => {
    if (url.endsWith("/login")) return json(tokens());
    if (url.endsWith("/logout")) return new Response(null, { status: 204 });
    return new Promise((resolve) => {
      resolveResponse = resolve;
    });
  });
  await client.login(profile.email, "test-password");
  const pending = client.request("/me/assets");
  await client.logout();
  resolveResponse(json({ items: ["previous account"] }));
  await assert.rejects(
    pending,
    (error: unknown) =>
      error instanceof ApiError && error.code === "SESSION_CHANGED",
  );
  assert.equal(store.value(), null);
});
test("failed remote logout still clears local session and reports unconfirmed revocation", async () => {
  const store = memory();
  const client = new ApiClient(base, store.vault, async (url) => {
    if (url.endsWith("/login")) return json(tokens());
    throw new Error();
  });
  await client.login(profile.email, "test-password");
  assert.equal(await client.logout(), false);
  assert.equal(store.value(), null);
  await assert.rejects(client.request("/me"), ApiError);
});
test("companion rejects operational routes", async () => {
  const client = new ApiClient(base, memory().vault);
  await assert.rejects(
    client.request("/users"),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
});

test("secure storage failure during logout still attempts remote revocation", async () => {
  let failClear = false;
  let revoked = false;
  const store = memory();
  const client = new ApiClient(
    base,
    {
      ...store.vault,
      clear: async () => {
        if (failClear) throw new Error("storage unavailable");
        await store.vault.clear();
      },
    },
    async (url) => {
      if (url.endsWith("/login")) return json(tokens());
      if (url.endsWith("/logout")) {
        revoked = true;
        return new Response(null, { status: 204 });
      }
      throw new Error();
    },
  );
  await client.login(profile.email, "test-password");
  failClear = true;
  await assert.rejects(
    client.logout(),
    (failure: unknown) =>
      failure instanceof ApiError && failure.code === "STORAGE",
  );
  assert.equal(revoked, true);
});
