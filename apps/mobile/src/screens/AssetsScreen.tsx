import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { AssetRow, Header } from "../components/Common";
import { Pagination, RemoteState } from "../components/RemoteState";
import { usePage } from "../hooks/useResource";
import { assetView } from "../api/presentation";
import type { PersonalAsset } from "../api/contracts";
import { useTheme } from "../ThemeProvider";
export function AssetsScreen() {
  const { styles } = useTheme();
  const result = usePage<PersonalAsset>("/me/assets");
  return (
    <>
      <Header
        title="Mis activos"
        subtitle="Los equipos y recursos asignados a vos."
      />
      <RemoteState {...result} empty={result.data?.totalElements === 0} />
      <View style={styles.card}>
        {result.data?.items.map((asset) => (
          <Pressable
            key={asset.id}
            accessibilityRole="button"
            accessibilityLabel={`Ver ${asset.name}`}
            onPress={() =>
              router.push({
                pathname: "/assets/[id]",
                params: { id: asset.id },
              })
            }
          >
            <AssetRow asset={assetView(asset)} />
          </Pressable>
        ))}
      </View>
      <Pagination {...result} totalPages={result.data?.totalPages ?? 0} />
    </>
  );
}
