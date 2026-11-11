import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Header } from "../components/Common";
import { RemoteState } from "../components/RemoteState";
import { useSession } from "../auth/SessionProvider";
import { useResource } from "../hooks/useResource";
import { initials, roles } from "../api/presentation";
import type { Profile } from "../api/contracts";
import { styles } from "../theme";
import { PushSettings } from "../push/PushProvider";
export function ProfileScreen() {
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
      <PushSettings />
      <Pressable disabled={busy} style={styles.signOutButton} onPress={signOut}>
        <Text style={styles.signOutText}>
          {busy ? "Cerrando…" : "Cerrar sesión"}
        </Text>
      </Pressable>
    </>
  );
}
