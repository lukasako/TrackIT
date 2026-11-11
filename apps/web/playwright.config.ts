import { defineConfig } from "@playwright/test";
const url = new URL(
  process.env.TRACKIT_TEST_API_URL || "http://127.0.0.1:18081/api/v1",
);
if (
  process.env.TRACKIT_TEST_ISOLATED !== "true" ||
  url.protocol !== "http:" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/api/v1"
)
  throw new Error(
    "E2E solo puede ejecutarse contra una API descartable en loopback.",
  );
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  retries: 0,
  timeout: 60000,
  use: {
    baseURL: "http://localhost:5173",
    channel: process.env.TRACKIT_TEST_BROWSER_CHANNEL || "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host localhost --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    env: { VITE_API_BASE_URL: "/api/v1", VITE_API_PROXY_TARGET: url.origin },
  },
});
