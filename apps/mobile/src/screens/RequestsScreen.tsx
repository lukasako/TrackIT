import { ThemedText as Text } from "../components/ThemedText";
import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Header, RequestRow } from "../components/Common";
import { Pagination, RemoteState } from "../components/RemoteState";
import { usePage } from "../hooks/useResource";
import { requestView } from "../api/presentation";
import type { PersonalRequest } from "../api/contracts";
import { useTheme } from "../ThemeProvider";
export function RequestsScreen() {
  const { styles, C } = useTheme();
  const result = usePage<PersonalRequest>("/me/requests");
  return (
    <>
      <Header
        title="Mis solicitudes"
        subtitle="Seguí el estado de tus consultas a IT."
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nueva solicitud"
        style={[styles.loginButton, { gap: 8 }]}
        onPress={() => router.push("/requests/new")}
      >
        <Plus size={18} color={C.onPrimary} />
        <Text style={styles.loginButtonText}>Nueva solicitud</Text>
      </Pressable>
      <RemoteState {...result} empty={result.data?.totalElements === 0} />
      <View style={styles.card}>
        {result.data?.items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`Ver ${item.code}`}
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
      <Pagination {...result} totalPages={result.data?.totalPages ?? 0} />
    </>
  );
}
