import { ThemeProvider, useTheme } from "../ThemeProvider";
import { ThemedText as Text } from "../components/ThemedText";
import { Stack, type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ActivityIndicator, Pressable, View } from "react-native";
import { SessionProvider, useSession } from "../auth/SessionProvider";
function Navigation() {
  const { C, dark } = useTheme();
  const { user, loading } = useSession();
  if (loading)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          backgroundColor: C.background,
        }}
      >
        <ActivityIndicator accessibilityLabel="Restaurando sesión" />
      </View>
    );
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: C.background },
        }}
      >
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(private)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SessionProvider>
          <Navigation />
        </SessionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, padding: 24, justifyContent: "center", gap: 16 }}>
      <Text>No se pudo mostrar esta pantalla.</Text>
      <Pressable onPress={retry}>
        <Text>Volver a intentar</Text>
      </Pressable>
    </View>
  );
}
