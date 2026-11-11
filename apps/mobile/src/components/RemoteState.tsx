import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { C, styles } from "../theme";
export function RemoteState({
  loading,
  error,
  empty,
  reload,
}: {
  loading: boolean;
  error: string;
  empty?: boolean;
  reload(): unknown;
}) {
  return (
    <View style={{ paddingVertical: 16, gap: 12 }}>
      {loading ? (
        <ActivityIndicator
          color={C.primary}
          accessibilityLabel="Cargando información"
        />
      ) : error ? (
        <Text accessibilityRole="alert" style={{ color: C.red }}>
          {error}
        </Text>
      ) : empty ? (
        <Text style={{ color: C.secondary }}>
          No hay registros para mostrar.
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void reload();
        }}
        disabled={loading}
      >
        <Text style={styles.textAction}>Actualizar</Text>
      </Pressable>
    </View>
  );
}
export function Pagination({
  page,
  totalPages,
  loading,
  previous,
  next,
}: {
  page: number;
  totalPages: number;
  loading: boolean;
  previous(): void;
  next(): void;
}) {
  return totalPages > 1 ? (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: 20,
      }}
    >
      <Pressable
        disabled={loading || page === 0}
        onPress={previous}
        accessibilityRole="button"
      >
        <Text style={{ color: page === 0 ? C.muted : C.primary }}>
          Anterior
        </Text>
      </Pressable>
      <Text>
        {page + 1} / {totalPages}
      </Text>
      <Pressable
        disabled={loading || page + 1 >= totalPages}
        onPress={next}
        accessibilityRole="button"
      >
        <Text style={{ color: page + 1 >= totalPages ? C.muted : C.primary }}>
          Siguiente
        </Text>
      </Pressable>
    </View>
  ) : null;
}
