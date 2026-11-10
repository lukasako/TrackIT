import type { ConfigContext, ExpoConfig } from "expo/config";
export default ({ config }: ConfigContext): ExpoConfig => {
  const release =
    process.env.EAS_BUILD_PROFILE === "production" ||
    process.env.EAS_BUILD_PROFILE === "preview";
  const push = process.env.TRACKIT_PUSH_ENABLED === "true";
  const identifier = process.env.TRACKIT_APP_IDENTIFIER;
  const api = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (release) {
    const url = api ? new URL(api) : null;
    if (
      !identifier ||
      !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(identifier) ||
      !url ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname.replace(/\/$/, "") !== "/api/v1"
    )
      throw new Error(
        "Release requiere identificador válido y API HTTPS terminada en /api/v1, sin credenciales ni parámetros.",
      );
  }
  const platform = process.env.EAS_BUILD_PLATFORM;
  if (
    push &&
    ((!process.env.GOOGLE_SERVICES_JSON && platform !== "ios") ||
      (!process.env.GOOGLE_SERVICE_INFO_PLIST && platform !== "android"))
  )
    throw new Error(
      "Push requiere la configuración Firebase de cada plataforma que se va a compilar.",
    );
  return {
    ...config,
    name: "Track IT",
    slug: config.slug ?? "mobile",
    scheme: "trackit",
    ios: {
      ...config.ios,
      bundleIdentifier: identifier ?? "com.trackit.mobile.dev",
      ...(push
        ? {
            googleServicesFile: process.env.GOOGLE_SERVICE_INFO_PLIST,
            entitlements: { "aps-environment": "production" },
            infoPlist: { UIBackgroundModes: ["remote-notification"] },
          }
        : {}),
    },
    android: {
      ...config.android,
      allowBackup: false,
      package: identifier ?? "com.trackit.mobile.dev",
      ...(push ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
    extra: {
      ...config.extra,
      pushEnabled: push,
      ...(process.env.EXPO_PROJECT_ID
        ? { eas: { projectId: process.env.EXPO_PROJECT_ID } }
        : {}),
    },
    plugins: [
      "expo-status-bar",
      "expo-router",
      "expo-secure-store",
      [
        "expo-build-properties",
        {
          android: { usesCleartextTraffic: !release },
          ...(push ? { ios: { useFrameworks: "static" } } : {}),
        },
      ],
      ...(push
        ? [
            "@react-native-firebase/app",
            "@react-native-firebase/messaging",
            ["expo-notifications", { defaultChannel: "trackit" }] as [
              string,
              Record<string, unknown>,
            ],
          ]
        : []),
    ],
  };
};
