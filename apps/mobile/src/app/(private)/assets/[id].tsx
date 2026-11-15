import { ThemedText as Text } from "../../../components/ThemedText";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useResource } from "../../../hooks/useResource";
import { AssetRow, Header } from "../../../components/Common";
import { RemoteState } from "../../../components/RemoteState";
import { assetView, dateLabel } from "../../../api/presentation";
import type { PersonalAsset } from "../../../api/contracts";
import { useTheme } from "../../../ThemeProvider";
export default function AssetDetail() {
  const { styles } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const result = useResource<PersonalAsset>(
    `/me/assets/${encodeURIComponent(id)}`,
  );
  const asset = result.data;
  return (
    <>
      <Header
        title="Detalle del activo"
        subtitle={asset?.code ?? "Activo asignado"}
        onBack={() => router.replace("/assets")}
      />
      <RemoteState {...result} />
      {asset ? (
        <View style={styles.card}>
          <AssetRow asset={assetView(asset)} />
          <View style={{ padding: 16, gap: 12 }}>
            <Text>
              Condición física:{" "}
              {
                { NEW: "Nuevo", GOOD: "Buena", FAIR: "Regular", POOR: "Mala" }[
                  asset.condition
                ]
              }
            </Text>
            <Text>Asignado desde: {dateLabel(asset.assignedAt)}</Text>
          </View>
        </View>
      ) : null}
    </>
  );
}
