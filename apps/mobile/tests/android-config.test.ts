import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import configure from "../app.config.ts";
import type { ConfigContext } from "expo/config";
import { execFileSync } from "node:child_process";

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
test("generated Android manifest resolves Expo and Firebase notification metadata", () => {
  const directory = mkdtempSync(join(tmpdir(), "trackit-android-manifest-"));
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
    const output = execFileSync(
      process.execPath,
      ["node_modules/expo/bin/cli", "config", "--type", "introspect", "--json"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          EXPO_NO_DOTENV: "1",
          EAS_BUILD_PROFILE: "preview",
          TRACKIT_PUSH_ENABLED: "true",
          TRACKIT_APP_IDENTIFIER: "com.trackit.trackit",
          TRACKIT_FIREBASE_PROJECT_ID: "trackit-dv",
          GOOGLE_SERVICES_JSON: file,
          EXPO_PUBLIC_API_BASE_URL: "https://api.example.invalid/api/v1",
        },
      },
    );
    const manifest =
      JSON.parse(output)._internal.modResults.android.manifest.manifest;
    const metadata = manifest.application[0]["meta-data"].map(
      (entry: { $: Record<string, string> }) => entry.$,
    );
    const channel = metadata.find(
      (entry: Record<string, string>) =>
        entry["android:name"] ===
        "com.google.firebase.messaging.default_notification_channel_id",
    );
    const color = metadata.find(
      (entry: Record<string, string>) =>
        entry["android:name"] ===
        "com.google.firebase.messaging.default_notification_color",
    );
    assert.equal(manifest.$["xmlns:tools"], "http://schemas.android.com/tools");
    assert.equal(channel["android:value"], "trackit");
    assert.equal(channel["tools:replace"], "android:value");
    assert.equal(color["android:resource"], "@color/notification_icon_color");
    assert.equal(color["tools:replace"], "android:resource");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
