import { ThemedText as Text } from "../components/ThemedText";
import { Pressable, View } from "react-native";
import { Package, Workflow } from "lucide-react-native";
import { router } from "expo-router";
import { useSession } from "../auth/SessionProvider";
import { useResource } from "../hooks/useResource";
import { RemoteState } from "../components/RemoteState";
import { AssetRow, RequestRow, SectionTitle } from "../components/Common";
import { assetView, requestView } from "../api/presentation";
import type { Page, PersonalAsset, PersonalRequest } from "../api/contracts";
import { useTheme } from "../ThemeProvider";
export function DashboardScreen() {
  const { C, styles } = useTheme();
  const { user } = useSession();
  const assets = useResource<Page<PersonalAsset>>("/me/assets?size=2");
  const requests = useResource<Page<PersonalRequest>>("/me/requests?size=2");
  const summary = useResource<Page<PersonalRequest>>("/me/requests?size=1");
  const rejected = useResource<Page<PersonalRequest>>(
    "/me/requests?size=1&status=REJECTED",
  );
  const closed = useResource<Page<PersonalRequest>>(
    "/me/requests?size=1&status=CLOSED",
  );
  const cancelled = useResource<Page<PersonalRequest>>(
    "/me/requests?size=1&status=CANCELLED",
  );
  const sources = [summary, rejected, closed, cancelled];
  const ready = sources.every((item) => item.data !== null);
  const counts = ready
    ? Math.max(
        0,
        summary.data!.totalElements -
          rejected.data!.totalElements -
          closed.data!.totalElements -
          cancelled.data!.totalElements,
      )
    : null;
  const countError = sources.find((item) => item.error)?.error ?? "";
  const reloadCounts = () => Promise.all(sources.map((item) => item.reload()));
  return (
    <>
      <View style={styles.greetingBlock}>
        <Text style={styles.greetingEyebrow}>MI ESPACIO</Text>
        <Text style={styles.greetingTitle}>¡Hola, {user?.firstName}!</Text>
        <Text style={styles.greetingSubtitle}>
          Esto es lo que pasa con tus recursos IT.
        </Text>
      </View>
      <View style={styles.metricRow}>
        <Pressable
          style={[styles.metricCard, styles.metricCardPrimary]}
          onPress={() => router.push("/assets")}
        >
          <Package size={24} color={C.onPrimary} />
          <Text style={[styles.metricValue, styles.metricValuePrimary]}>
            {assets.data?.totalElements ?? "—"}
          </Text>
          <Text style={[styles.metricCaption, styles.metricCaptionPrimary]}>
            activos a tu cargo
          </Text>
        </Pressable>
        <Pressable
          style={styles.metricCard}
          onPress={() => router.push("/requests")}
        >
          <Workflow size={24} color={C.primary} />
          <Text style={styles.metricValue}>{counts ?? "—"}</Text>
          <Text style={styles.metricCaption}>pendientes de cierre</Text>
        </Pressable>
      </View>
      <RemoteState
        loading={sources.some((item) => item.loading)}
        error={countError}
        reload={reloadCounts}
      />
      <SectionTitle
        title="Mis activos"
        action="Ver todos"
        onAction={() => router.push("/assets")}
      />
      <RemoteState
        {...assets}
        reload={() => {
          void assets.reload();
          void reloadCounts();
        }}
        empty={assets.data?.totalElements === 0}
      />
      <View style={styles.card}>
        {assets.data?.items.map((asset) => (
          <Pressable
            key={asset.id}
            onPress={() =>
              router.push({
                pathname: "/assets/[id]",
                params: { id: asset.id },
              })
            }
          >
            <AssetRow asset={assetView(asset)} compact />
          </Pressable>
        ))}
      </View>
      <SectionTitle
        title="Solicitudes recientes"
        action="Ver todas"
        onAction={() => router.push("/requests")}
      />
      <RemoteState {...requests} empty={requests.data?.totalElements === 0} />
      <View style={styles.card}>
        {requests.data?.items.map((item) => (
          <Pressable
            key={item.id}
            onPress={() =>
              router.push({
                pathname: "/requests/[id]",
                params: { id: item.id },
              })
            }
          >
            <RequestRow item={requestView(item)} />
          </Pressable>
        ))}
      </View>
    </>
  );
}
