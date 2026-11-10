import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { usePage, useResource } from "../../../hooks/useResource";
import { Header, RequestStatusPill } from "../../../components/Common";
import { Pagination, RemoteState } from "../../../components/RemoteState";
import { dateLabel, requestTypes } from "../../../api/presentation";
import type { RequestDetail, RequestComment } from "../../../api/contracts";
import { styles } from "../../../theme";
export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/me/requests/${encodeURIComponent(id)}`;
  const result = useResource<RequestDetail>(path);
  const comments = usePage<RequestComment>(`${path}/comments`);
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
          <Text style={styles.sectionTitle}>Comentarios</Text>
          <RemoteState
            {...comments}
            empty={comments.data?.totalElements === 0}
          />
          {comments.data?.items.map((comment) => (
            <View
              key={comment.id}
              style={[styles.card, { padding: 16, marginVertical: 6 }]}
            >
              <Text style={styles.listRowTitle}>{comment.authorName}</Text>
              <Text>{comment.body}</Text>
              <Text style={styles.requestDate}>
                {dateLabel(comment.createdAt)}
              </Text>
            </View>
          ))}
          <Pagination
            {...comments}
            totalPages={comments.data?.totalPages ?? 0}
          />
        </>
      ) : null}
    </>
  );
}
