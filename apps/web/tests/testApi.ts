import { WebApi } from "../src/api/client.ts";
export function testEnvironment() {
  const base = process.env.TRACKIT_TEST_API_URL ?? "";
  const url = new URL(base);
  if (
    process.env.TRACKIT_TEST_ISOLATED !== "true" ||
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.pathname !== "/api/v1"
  )
    throw new Error("Las pruebas requieren una API HTTP aislada en loopback.");
  const email = process.env.TRACKIT_TEST_ADMIN_EMAIL;
  const password = process.env.TRACKIT_TEST_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error("Faltan las credenciales del ADMIN de prueba.");
  return { base, email, password };
}
export function testClient(base: string) {
  let cookie = "";
  return new WebApi(base, (async (url, options) => {
    const headers = new Headers(options?.headers);
    headers.set("Origin", "http://localhost:5173");
    if (cookie) headers.set("Cookie", cookie);
    const response = await fetch(url, { ...options, headers });
    for (const value of response.headers.getSetCookie()) {
      if (value.startsWith("trackit_refresh="))
        cookie = /Max-Age=0(?:;|$)/i.test(value) ? "" : value.split(";")[0];
    }
    return response;
  }) as typeof fetch);
}
let fixtureSession: { key: string; client: Promise<WebApi> } | undefined;
export async function withFixtureAdmin(action: (admin: WebApi) => Promise<void>) {
  const env = testEnvironment();
  const key = `${env.base}:${env.email}`;
  if (fixtureSession?.key !== key) fixtureSession = { key, client: (async () => { const admin = testClient(env.base); await admin.login(env.email, env.password); return admin; })() };
  await action(await fixtureSession.client);
}
