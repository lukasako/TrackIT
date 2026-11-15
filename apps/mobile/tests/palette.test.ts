import test from "node:test";
import assert from "node:assert/strict";
import {
  lightPalette,
  darkPalette,
  parseThemePreference,
  isDarkTheme,
} from "../src/palette.ts";
function luminance(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
test("appearance respects explicit choices and safely falls back to the system", () => {
  assert.equal(parseThemePreference("unexpected"), "system");
  assert.equal(isDarkTheme("light", "dark"), false);
  assert.equal(isDarkTheme("dark", "light"), true);
  assert.equal(isDarkTheme("system", "dark"), true);
  assert.equal(isDarkTheme("system", null), false);
});
test("both palettes preserve readable text and primary button contrast", () => {
  for (const palette of [lightPalette, darkPalette])
    for (const [foreground, background] of [
      [palette.ink, palette.surface],
      [palette.secondary, palette.background],
      [palette.primary, palette.primaryLight],
      [palette.onPrimary, palette.action],
    ]) {
      const values = [luminance(foreground), luminance(background)].sort(
        (a, b) => a - b,
      );
      assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= 4.5);
    }
});
