export const lightPalette = {
  action: "#4F39F6",
  onPrimary: "#FFFFFF",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  ink: "#0F172B",
  secondary: "#45556C",
  muted: "#62748E",
  border: "#E2E8F0",
  navy: "#101321",
  primary: "#4F39F6",
  primaryLight: "#EEF2FF",
  green: "#007A55",
  greenLight: "#ECFDF5",
  amber: "#BB4D00",
  amberLight: "#FFFBEB",
  blue: "#1447E6",
  blueLight: "#EFF6FF",
  red: "#C70036",
  redLight: "#FFF1F2",
};
export const darkPalette: Record<keyof typeof lightPalette, string> = {
  action: "#4F46E5",
  onPrimary: "#FFFFFF",
  background: "#0B0D12",
  surface: "#11141B",
  ink: "#F1F5F9",
  secondary: "#CBD5E1",
  muted: "#94A3B8",
  border: "#334155",
  navy: "#F8FAFC",
  primary: "#A5B4FC",
  primaryLight: "#24294C",
  green: "#6EE7B7",
  greenLight: "#052E25",
  amber: "#FCD34D",
  amberLight: "#342610",
  blue: "#93C5FD",
  blueLight: "#172554",
  red: "#FDA4AF",
  redLight: "#3B1324",
};
export type ThemePreference = "system" | "light" | "dark";
export function parseThemePreference(value: string | null): ThemePreference {
  return value === "dark" || value === "light" ? value : "system";
}
export function isDarkTheme(
  preference: ThemePreference,
  system: string | null | undefined,
) {
  return (
    preference === "dark" || (preference === "system" && system === "dark")
  );
}
