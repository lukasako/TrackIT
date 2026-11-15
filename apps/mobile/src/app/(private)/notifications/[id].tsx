import { ThemedText as Text } from "../../../components/ThemedText";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSession } from "../../../auth/SessionProvider";
import { useResource } from "../../../hooks/useResource";
import { Header } from "../../../components/Common";
import { RemoteState } from "../../../components/RemoteState";
import { dateLabel } from "../../../api/presentation";
import { invalidateResource } from "../../../api/resourceEvents";
import { errorMessage } from "../../../api/client";
import type { Notification } from "../../../api/contracts";
import { useTheme } from "../../../ThemeProvider";
export default function NotificationDetail() {
  const { styles } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/me/notifications/${encodeURIComponent(id)}`;
  const { client } = useSession();
  const result = useResource<Notification>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const item = result.data;
  const mark = async () => {
    if (!item || busy) return;
    setBusy(true);
    setError("");
    try {
      await client!.request(`${path}/read`, {
        method: "PUT",
        body: JSON.stringify({ read: !item.readAt }),
      });
      await invalidateResource("/me/notifications");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Header
        title="Notificación"
        subtitle={item?.title ?? "Detalle"}
        onBack={() => router.replace("/notifications")}
      />
      <RemoteState {...result} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.loginError}>
          {error}
        </Text>
      ) : null}
      {item ? (
        <View style={[styles.card, { padding: 16, gap: 16 }]}>
          <Text style={styles.sectionTitle}>{item.title}</Text>
          <Text>{item.message}</Text>
          <Text>{dateLabel(item.createdAt)}</Text>
          {item.relatedCode ? <Text>{item.relatedCode}</Text> : null}
          <Pressable
            accessibilityRole="button"
            style={styles.actionButton}
            disabled={busy}
            onPress={mark}
          >
            <Text style={styles.textAction}>
              {busy
                ? "Guardando…"
                : item.readAt
                  ? "Marcar como no leída"
                  : "Marcar como leída"}
            </Text>
          </Pressable>
          {item.resourceId &&
          (item.resourceType === "REQUEST" || item.resourceType === "ASSET") ? (
            <Pressable
              accessibilityRole="button"
              style={styles.actionButton}
              onPress={() =>
                router.push({
                  pathname:
                    item.resourceType === "REQUEST"
                      ? "/requests/[id]"
                      : "/assets/[id]",
                  params: { id: item.resourceId! },
                })
              }
            >
              <Text style={styles.textAction}>Ver recurso relacionado</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
