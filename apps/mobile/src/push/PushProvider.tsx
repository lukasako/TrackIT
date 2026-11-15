import { ThemedText as Text } from "../components/ThemedText";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform, Pressable, View } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useSession } from "../auth/SessionProvider";
import { invalidateResource } from "../api/resourceEvents";
import { errorMessage } from "../api/client";
import { useTheme } from "../ThemeProvider";

const pushContext = createContext({
  available: false,
  status: "Notificaciones push no configuradas.",
  busy: false,
  enable: async () => {},
  disable: async () => {},
});
const installationKey = "trackit.installation.v1";
const enabledKey = "trackit.push.enabled";
const notificationId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function PushProvider({ children }: { children: ReactNode }) {
  const { client, user } = useSession();
  const configured =
    Platform.OS === "android" &&
    Constants.expoConfig?.extra?.pushEnabled === true &&
    Constants.executionEnvironment !== "storeClient";
  const [status, setStatus] = useState(
    configured
      ? "Podés activar los avisos push."
      : "Push pendiente de configurar Firebase y compilar la app.",
  );
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const registrations = useRef<Promise<void>>(Promise.resolve());
  const desired = useRef(false);
  const subscriptions = useRef<(() => void)[]>([]);
  const deviceId = useRef<string | null>(null);
  const opened = useRef<Set<string>>(new Set());
  const clearSubscriptions = useCallback(() => {
    subscriptions.current.forEach((remove) => remove());
    subscriptions.current = [];
  }, []);
  const open = useCallback((id: unknown) => {
    if (!active.current || !notificationId(id) || opened.current.has(id))
      return;
    opened.current.add(id);
    if (opened.current.size > 100)
      opened.current.delete(opened.current.values().next().value!);
    router.push({ pathname: "/notifications/[id]", params: { id } });
  }, []);
  const register = useCallback(
    (token: string, installationId: string) => {
      registrations.current = registrations.current
        .catch(() => {})
        .then(async () => {
          if (!active.current || !desired.current) return;
          const result = await client!.request<{ id: string }>(
            `/me/devices/${installationId}`,
            {
              method: "PUT",
              body: JSON.stringify({
                token,
                platform: Platform.OS === "ios" ? "IOS" : "ANDROID",
              }),
            },
          );
          deviceId.current = result.id;
        });
      return registrations.current;
    },
    [client],
  );
  const setup = useCallback(
    async (prompt: boolean) => {
      if (!configured || !active.current) return;
      const messaging = await import("@react-native-firebase/messaging");
      const notifications = await import("expo-notifications");
      if (!active.current) return;
      const instance = messaging.getMessaging();
      if (Platform.OS === "android") {
        await notifications.setNotificationChannelAsync("trackit", {
          name: "Track IT",
          importance: notifications.AndroidImportance.DEFAULT,
        });
        const permission = prompt
          ? await notifications.requestPermissionsAsync()
          : await notifications.getPermissionsAsync();
        if (!permission.granted) throw new Error("PERMISSION");
      } else {
        const permission = prompt
          ? await messaging.requestPermission(instance)
          : await messaging.hasPermission(instance);
        if (
          permission !== messaging.AuthorizationStatus.AUTHORIZED &&
          permission !== messaging.AuthorizationStatus.PROVISIONAL
        )
          throw new Error("PERMISSION");
        await messaging.registerDeviceForRemoteMessages(instance);
      }
      if (!active.current || !desired.current) return;
      let installationId = await SecureStore.getItemAsync(installationKey);
      if (!installationId) {
        installationId = Crypto.randomUUID();
        await SecureStore.setItemAsync(installationKey, installationId);
      }
      const token = await messaging.getToken(instance);
      if (!active.current || !desired.current) return;
      await register(token, installationId);
      if (!active.current || !desired.current) return;
      clearSubscriptions();
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
      subscriptions.current = [
        messaging.onTokenRefresh(instance, (nextToken) => {
          void register(nextToken, installationId!).catch((failure) => {
            if (active.current) setStatus(errorMessage(failure));
          });
        }),
        messaging.onNotificationOpenedApp(instance, (message) =>
          open(message.data?.notificationId),
        ),
        messaging.onMessage(instance, async (message) => {
          if (
            !active.current ||
            !desired.current ||
            !notificationId(message.data?.notificationId)
          )
            return;
          await invalidateResource("/me/notifications");
          await notifications.scheduleNotificationAsync({
            identifier: message.data.notificationId,
            content: {
              title: "Track IT",
              body: "Tenés una nueva notificación.",
              data: { notificationId: message.data.notificationId },
            },
            trigger: null,
          });
        }),
        (() => {
          const subscription =
            notifications.addNotificationResponseReceivedListener((response) =>
              open(response.notification.request.content.data?.notificationId),
            );
          return () => subscription.remove();
        })(),
      ];
      const initial = await messaging.getInitialNotification(instance);
      open(initial?.data?.notificationId);
      const response = await notifications.getLastNotificationResponseAsync();
      open(response?.notification.request.content.data?.notificationId);
      await notifications.clearLastNotificationResponseAsync();
      if (active.current)
        setStatus("Notificaciones push activas en esta sesión.");
    },
    [configured, register, clearSubscriptions, open],
  );
  useEffect(() => {
    active.current = true;
    let running = false;
    const sync = async () => {
      if (running) return;
      running = true;
      try {
        desired.current =
          (await SecureStore.getItemAsync(enabledKey)) === "true";
        if (desired.current) await setup(false);
      } catch {
        if (active.current)
          setStatus(
            "No se pudo activar push. Revisá los permisos y volvé a intentar desde el perfil.",
          );
      } finally {
        running = false;
      }
    };
    void sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
    });
    return () => {
      active.current = false;
      desired.current = false;
      clearSubscriptions();
      subscription.remove();
    };
  }, [setup, clearSubscriptions, user?.id]);
  return (
    <pushContext.Provider
      value={{
        available: configured,
        status,
        busy,
        async enable() {
          if (!configured || busy) return;
          setBusy(true);
          desired.current = true;
          try {
            await setup(true);
            if (active.current)
              await SecureStore.setItemAsync(enabledKey, "true");
          } catch (failure) {
            if (active.current)
              setStatus(
                failure instanceof Error && failure.message === "PERMISSION"
                  ? "Permiso de notificaciones denegado. Podés habilitarlo en ajustes del dispositivo."
                  : errorMessage(failure),
              );
          } finally {
            if (active.current) setBusy(false);
          }
        },
        async disable() {
          if (!configured || busy) return;
          setBusy(true);
          desired.current = false;
          clearSubscriptions();
          try {
            await registrations.current.catch(() => {});
            const devices =
              await client!.request<{ id: string; installationId: string }[]>(
                "/me/devices",
              );
            const installation =
              await SecureStore.getItemAsync(installationKey);
            const device = devices.find(
              (item) =>
                item.id === deviceId.current ||
                item.installationId === installation,
            );
            if (device)
              await client!.request(`/me/devices/${device.id}`, {
                method: "DELETE",
              });
            await SecureStore.setItemAsync(enabledKey, "false");
            const notifications = await import("expo-notifications");
            await notifications.dismissAllNotificationsAsync();
            if (active.current) setStatus("Notificaciones push desactivadas.");
          } catch (failure) {
            if (active.current) setStatus(errorMessage(failure));
          } finally {
            if (active.current) setBusy(false);
          }
        },
      }}
    >
      {children}
    </pushContext.Provider>
  );
}
export function PushSettings() {
  const { styles } = useTheme();
  const { available, status, busy, enable, disable } = useContext(pushContext);
  return (
    <View style={{ paddingVertical: 20, gap: 16 }}>
      <Text style={styles.sectionTitle}>Notificaciones push</Text>
      <Text>{status}</Text>
      <Pressable
        accessibilityRole="button"
        style={styles.actionButton}
        disabled={busy || !available}
        onPress={enable}
      >
        <Text style={styles.textAction}>Activar o reintentar</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={styles.actionButton}
        disabled={busy || !available}
        onPress={disable}
      >
        <Text style={styles.textAction}>Desactivar push</Text>
      </Pressable>
    </View>
  );
}
