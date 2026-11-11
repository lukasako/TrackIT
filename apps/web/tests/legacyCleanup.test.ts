import test from "node:test";
import assert from "node:assert/strict";
import { removeLegacyRecords } from "../src/storage/legacyCleanup.ts";

test("cleanup removes only obsolete application records and preserves preferences and unrelated data", () => {
  const values = new Map([
    ["track-it-users-demo-v1", "old records"],
    ["track-it-demo-account-id", "old session"],
    ["track-it-demo-password-overrides-v1", "old credentials"],
    ["track-it-assets-demo-v1", "old inventory"],
    ["track-it-theme", "dark"],
    ["another-application-demo", "keep"],
    ["track-it-production-setting", "keep"],
  ]);
  const storage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  assert.equal(
    removeLegacyRecords(() => storage),
    4,
  );
  assert.deepEqual(
    [...values.keys()],
    [
      "track-it-theme",
      "another-application-demo",
      "track-it-production-setting",
    ],
  );
  assert.equal(
    removeLegacyRecords(() => storage),
    0,
  );
});

test("storage restrictions cannot enable obsolete records or prevent startup", () => {
  assert.equal(
    removeLegacyRecords(() => {
      throw new Error("Storage blocked");
    }),
    0,
  );
});
