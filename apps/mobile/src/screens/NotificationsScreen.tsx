import { ThemedText as Text } from "../components/ThemedText";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Header, NoticeRow } from "../components/Common";
import { Pagination, RemoteState } from "../components/RemoteState";
import { usePage, useResource } from "../hooks/useResource";
import { noticeView } from "../api/presentation";
import type { Notification } from "../api/contracts";
import { useSession } from "../auth/SessionProvider";
import { invalidateResource } from "../api/resourceEvents";
import { errorMessage } from "../api/client";
import { useTheme } from "../ThemeProvider";
export function NotificationsScreen() {
  const { styles } = useTheme();
  const { client } = useSession();
  const result = usePage<Notification>("/me/notifications");
  const unread = useResource<{ count: number }>(
    "/me/notifications/unread-count",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const markAll = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await client!.request("/me/notifications/read-all", { method: "POST" });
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
        title="Notificaciones"
        subtitle="Novedades sobre tu espacio IT."
      />
      <View style={styles.noticeSummary}>
        <Text style={styles.noticeSummaryTitle}>
          {unread.data
            ? `${unread.data.count} sin leer`
            : "Notificaciones personales"}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.actionButton}
          disabled={busy || !unread.data?.count}
          onPress={markAll}
        >
          <Text style={styles.textAction}>
            {busy ? "Guardando…" : "Marcar leídas"}
          </Text>
        </Pressable>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.loginError}>
          {error}
        </Text>
      ) : null}
      <RemoteState {...result} empty={result.data?.totalElements === 0} />
      <View style={styles.card}>
        {result.data?.items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/notifications/[id]",
                params: { id: item.id },
              })
            }
          >
            <NoticeRow notice={noticeView(item)} />
          </Pressable>
        ))}
      </View>
      <Pagination {...result} totalPages={result.data?.totalPages ?? 0} />
    </>
  );
}
