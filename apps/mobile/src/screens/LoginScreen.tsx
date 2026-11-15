import { ThemedText as Text } from "../components/ThemedText";
import { useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Moon,
  Sun,
} from "lucide-react-native";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { errorMessage } from "../api/client";
import { useSession } from "../auth/SessionProvider";
import { BrandMark } from "../components/Common";
import { useTheme } from "../ThemeProvider";

export function LoginScreen() {
  const { C, styles, dark, setPreference, ready } = useTheme();
  const { login, client, error: sessionError } = useSession();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const signIn = async () => {
    if (busy || !client) return;
    if (!email.trim() || !password.trim()) {
      setError("Ingresá tu correo y contraseña para continuar.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await login(email.trim().toLowerCase(), password);
      setPassword("");
    } catch (failure) {
      setError(errorMessage(failure));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView style={styles.loginRoot} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.loginScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
        >
          <View style={styles.loginTopAccent} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
            }
            disabled={!ready}
            onPress={() => setPreference(dark ? "light" : "dark")}
            style={[
              styles.iconButton,
              { alignSelf: "flex-end", marginBottom: 12 },
            ]}
          >
            {dark ? (
              <Sun color={C.ink} size={22} />
            ) : (
              <Moon color={C.ink} size={22} />
            )}
          </Pressable>
          <View style={styles.loginBrandArea}>
            <BrandMark size={58} />
            <View>
              <Text style={styles.loginBrandName}>
                Track <Text style={styles.brandNameAccent}>IT</Text>
              </Text>
              <Text style={styles.loginBrandCaption}>
                GESTIÓN DE ACTIVOS IT
              </Text>
            </View>
          </View>
          <View style={styles.loginIntro}>
            <Text style={styles.loginEyebrow}>BIENVENIDO/A</Text>
            <Text style={styles.loginTitle}>Todo tu mundo IT,</Text>
            <Text style={styles.loginTitleAccent}>en un solo lugar.</Text>
            <Text style={styles.loginDescription}>
              Consultá tus activos, seguí tus solicitudes y mantenete al día
              desde tu celular.
            </Text>
          </View>
          <View style={styles.loginFormCard}>
            <Text style={styles.loginFormTitle}>Iniciá sesión</Text>
            <Text style={styles.inputLabel}>Correo electrónico</Text>
            <View style={styles.inputWrap}>
              <Mail size={18} color={C.muted} />
              <TextInput
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setError("");
                }}
                placeholder="nombre@empresa.com"
                placeholderTextColor={C.muted}
                maxLength={160}
                textContentType="username"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.textInput}
                returnKeyType="next"
                accessibilityLabel="Correo electrónico"
              />
            </View>
            <Text style={styles.inputLabel}>Contraseña</Text>
            <View style={styles.inputWrap}>
              <LockKeyhole size={18} color={C.muted} />
              <TextInput
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setError("");
                }}
                placeholder="Ingresá tu contraseña"
                placeholderTextColor={C.muted}
                maxLength={72}
                textContentType="password"
                autoCorrect={false}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                style={styles.textInput}
                returnKeyType="done"
                onSubmitEditing={signIn}
                accessibilityLabel="Contraseña"
              />
              <Pressable
                onPress={() => setShowPassword((current) => !current)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                }
              >
                {showPassword ? (
                  <EyeOff size={20} color={C.secondary} />
                ) : (
                  <Eye size={20} color={C.secondary} />
                )}
              </Pressable>
            </View>
            {error || sessionError ? (
              <Text accessibilityRole="alert" style={styles.loginError}>
                {error || sessionError}
              </Text>
            ) : null}
            <Pressable
              disabled={busy || !client}
              accessibilityRole="button"
              onPress={signIn}
              style={({ pressed }) => [
                styles.loginButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.loginButtonText}>
                {busy ? "Ingresando…" : "Ingresar"}
              </Text>
              <ArrowRight
                size={20}
                color={C.onPrimary}
                style={{ position: "absolute", right: 18 }}
              />
            </Pressable>
            <Text style={styles.loginHelper}>
              ¿Problemas para ingresar? Contactá al equipo de IT.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
