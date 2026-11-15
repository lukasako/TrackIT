import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Header, RequestRow } from "../components/Common";
import { Pagination, RemoteState } from "../components/RemoteState";
import { usePage } from "../hooks/useResource";
import { requestView } from "../api/presentation";
import type { PersonalRequest } from "../api/contracts";
import { useTheme } from "../ThemeProvider";
export function RequestsScreen() {
  const { styles } = useTheme();
  const result = usePage<PersonalRequest>("/me/requests");
  return (
    <>
      <Header
        title="Mis solicitudes"
        subtitle="Seguí el estado de tus consultas a IT."
      />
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
