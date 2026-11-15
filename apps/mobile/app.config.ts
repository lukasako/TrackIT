import type { ConfigContext, ExpoConfig } from "expo/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
export default ({ config }: ConfigContext): ExpoConfig => {
  const release =
    process.env.EAS_BUILD_PROFILE === "production" ||
    process.env.EAS_BUILD_PROFILE === "preview";
  const push = process.env.TRACKIT_PUSH_ENABLED === "true";
  const identifier =
    process.env.TRACKIT_APP_IDENTIFIER || "com.trackit.trackit";
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON || "../google-services.json";
  const firebaseProject =
    process.env.TRACKIT_FIREBASE_PROJECT_ID || "trackit-dv";
  if (push && existsSync(resolve(googleServicesFile))) {
    const firebase = JSON.parse(
      readFileSync(resolve(googleServicesFile), "utf8"),
    );
    if (firebase.type === "service_account" || firebase.private_key)
      throw new Error(
        "Una cuenta de servicio no debe incluirse en la app. Usá google-services.json de Android.",
      );
    if (
      firebase.project_info?.project_id !== firebaseProject ||
      !firebase.client?.some(
        (client: {
          client_info?: { android_client_info?: { package_name?: string } };
        }) =>
          client.client_info?.android_client_info?.package_name === identifier,
      )
    )
      throw new Error(
        "La configuración Firebase no coincide con el proyecto y paquete Android de Track IT.",
      );
  }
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
  return {
    ...config,
    name: "Track IT",
    slug: config.slug ?? "trackit",
    scheme: "trackit",
    platforms: ["android"],
    android: {
      ...config.android,
      allowBackup: false,
      softwareKeyboardLayoutMode: "resize",
      package: identifier,
      ...(push ? { googleServicesFile } : {}),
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
      "expo-system-ui",
      "expo-router",
      "expo-secure-store",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          imageWidth: 96,
          backgroundColor: "#F8FAFC",
        },
      ],
      [
        "expo-build-properties",
        {
          android: { usesCleartextTraffic: !release },
        },
      ],
      ...(push
        ? [
            "@react-native-firebase/app",
            "@react-native-firebase/messaging",
            "./plugins/withNotificationMetadata",
            [
              "expo-notifications",
              {
                defaultChannel: "trackit",
                icon: "./assets/notification-icon.png",
                color: "#4F39F6",
              },
            ] as [string, Record<string, unknown>],
          ]
        : []),
    ],
  };
};
