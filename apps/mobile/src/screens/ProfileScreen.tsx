import { ThemedText as Text } from "../components/ThemedText";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Header } from "../components/Common";
import { RemoteState } from "../components/RemoteState";
import { useSession } from "../auth/SessionProvider";
import { useResource } from "../hooks/useResource";
import { initials, roles } from "../api/presentation";
import type { Profile } from "../api/contracts";
import { useTheme } from "../ThemeProvider";
import { PushSettings } from "../push/PushProvider";
export function ProfileScreen() {
  const {
    C,
    styles,
    preference,
    setPreference,
    ready,
    error: themeError,
  } = useTheme();
  const { logout } = useSession();
  const result = useResource<Profile>("/me");
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const revoked = await logout();
      if (!revoked)
        Alert.alert(
          "Sesión cerrada en este dispositivo",
          "No se pudo confirmar la revocación en el servidor. Podés revocar esa sesión desde otra sesión activa al recuperar conexión.",
        );
    } catch {
      Alert.alert(
        "Almacenamiento seguro",
        "No se pudo confirmar la eliminación local de la sesión. Volvé a intentar.",
      );
    } finally {
      setBusy(false);
    }
  };
  const user = result.data;
  return (
    <>
      <Header
        title="Mi perfil"
        subtitle="Tu cuenta en Track IT."
        onBack={() => router.back()}
      />
      <RemoteState {...result} />
      {user ? (
        <View style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Text style={styles.profileAvatarText}>
              {initials(user.firstName, user.lastName)}
            </Text>
          </View>
          <Text style={styles.profileName}>{user.fullName}</Text>
          <Text style={styles.profileRole}>
            {user.roles.map((role) => roles[role]).join(", ")}
          </Text>
          <Text style={styles.profileEmail}>{user.email}</Text>
          {[
            ["Legajo", user.employeeId],
            ["Área", user.department],
            ["Puesto", user.position],
            ["Teléfono", user.phone],
          ].map(([label, value]) => (
            <View key={label} style={styles.profileDetailRow}>
              <Text style={styles.profileDetailLabel}>{label}</Text>
              <Text style={styles.profileDetailValue}>
                {value || "Sin informar"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={[styles.card, { marginTop: 18, padding: 16, gap: 12 }]}>
        <Text style={styles.sectionTitle}>Apariencia</Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Tema de la aplicación"
          style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
        >
          {(
            [
              ["system", "Sistema"],
              ["light", "Claro"],
              ["dark", "Oscuro"],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              disabled={!ready}
              accessibilityRole="radio"
              accessibilityState={{
                checked: preference === value,
                disabled: !ready,
              }}
              onPress={() => setPreference(value)}
              style={[
                styles.actionButton,
                preference === value && {
                  backgroundColor: C.primaryLight,
                  borderColor: C.primary,
                },
              ]}
            >
              <Text style={styles.textAction}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {themeError ? (
          <Text accessibilityRole="alert" style={{ color: C.red }}>
            {themeError}
          </Text>
        ) : null}
      </View>
      <PushSettings />
      <Pressable disabled={busy} style={styles.signOutButton} onPress={signOut}>
        <Text style={styles.signOutText}>
          {busy ? "Cerrando…" : "Cerrar sesión"}
        </Text>
      </Pressable>
    </>
  );
}
