import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import configure from "../app.config.ts";
import type { ConfigContext } from "expo/config";

const context = {
  config: { name: "Track IT", slug: "mobile" },
} as ConfigContext;
function environment(
  values: Record<string, string | undefined>,
  run: () => void,
) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
test("Android release selects the Firebase package and needs no iOS file", () => {
  const directory = mkdtempSync(join(tmpdir(), "trackit-android-config-"));
  const file = join(directory, "google-services.json");
  try {
    writeFileSync(
      file,
      JSON.stringify({
        project_info: { project_id: "trackit-dv" },
        client: [
          {
            client_info: {
              android_client_info: { package_name: "com.trackit.trackit" },
            },
          },
        ],
      }),
    );
    environment(
      {
        EAS_BUILD_PROFILE: "preview",
        EAS_BUILD_PLATFORM: undefined,
        TRACKIT_APP_IDENTIFIER: undefined,
        TRACKIT_FIREBASE_PROJECT_ID: undefined,
        TRACKIT_PUSH_ENABLED: "true",
        GOOGLE_SERVICES_JSON: file,
        GOOGLE_SERVICE_INFO_PLIST: undefined,
        EXPO_PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1",
      },
      () => {
        const config = configure(context);
        assert.deepEqual(config.platforms, ["android"]);
        assert.equal(config.android?.package, "com.trackit.trackit");
        assert.equal(config.android?.googleServicesFile, file);
        assert.equal(config.extra?.pushEnabled, true);
        assert.equal(config.ios?.googleServicesFile, undefined);
        assert.equal(config.android?.allowBackup, false);
        writeFileSync(
          file,
          JSON.stringify({
            project_info: { project_id: "other-project" },
            client: [],
          }),
        );
        assert.throws(() => configure(context), /no coincide/);
        writeFileSync(
          file,
          JSON.stringify({
            type: "service_account",
            private_key: "test-only-invalid-placeholder",
          }),
        );
        assert.throws(() => configure(context), /cuenta de servicio/);
      },
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
test("Android release rejects a non-HTTPS API before producing an APK", () => {
  environment(
    {
      EAS_BUILD_PROFILE: "production",
      TRACKIT_PUSH_ENABLED: "false",
      EXPO_PUBLIC_API_BASE_URL: "http://api.example.invalid/api/v1",
    },
    () => {
      assert.throws(() => configure(context), /HTTPS/);
    },
  );
});
