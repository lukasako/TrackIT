import { ThemedText as Text } from "../../../components/ThemedText";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useResource } from "../../../hooks/useResource";
import { Header, RequestStatusPill } from "../../../components/Common";
import { RemoteState } from "../../../components/RemoteState";
import { dateLabel, requestTypes } from "../../../api/presentation";
import type { RequestDetail } from "../../../api/contracts";
import { RequestConversation } from "../../../components/RequestConversation";
import { useTheme } from "../../../ThemeProvider";
export default function RequestScreen() {
  const { styles } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/me/requests/${encodeURIComponent(id)}`;
  const result = useResource<RequestDetail>(path);
  const item = result.data;
  return (
    <>
      <Header
        title={item?.code ?? "Solicitud"}
        subtitle={item?.title ?? "Detalle de solicitud"}
        onBack={() => router.replace("/requests")}
      />
      <RemoteState {...result} />
      {item ? (
        <>
          <View style={[styles.card, { padding: 16, gap: 12 }]}>
            <RequestStatusPill status={item.status} />
            <Text>{requestTypes[item.type]}</Text>
            <Text>{item.description}</Text>
            <Text>
              Prioridad:{" "}
              {
                {
                  LOW: "Baja",
                  MEDIUM: "Media",
                  HIGH: "Alta",
                  URGENT: "Urgente",
                }[item.priority]
              }
            </Text>
            <Text>Última actualización: {dateLabel(item.updatedAt)}</Text>
            {item.rejectionReason ? (
              <Text>Motivo de rechazo: {item.rejectionReason}</Text>
            ) : null}
            {item.requestedItems.map((requested) => (
              <Text key={requested.id}>
                {requested.quantity} × {requested.category}:{" "}
                {requested.description}
              </Text>
            ))}
            {item.assets.map((asset) => (
              <Text key={asset.id}>
                {asset.code} · {asset.name} · {asset.model}
              </Text>
            ))}
          </View>
          <RequestConversation key={item.id} path={path} status={item.status} />
        </>
      ) : null}
    </>
  );
}
