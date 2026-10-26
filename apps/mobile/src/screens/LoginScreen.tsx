import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { BrandMark } from '../components/Common';
import { C, styles } from '../theme';

type Props = { onSignIn: (email: string) => void };

export function LoginScreen({ onSignIn }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const signIn = () => {
    if (!email.trim() || !password.trim()) {
      setError('Ingresá tu correo y contraseña para continuar.');
      return;
    }
    setError('');
    onSignIn(email.trim());
  };

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView style={styles.loginRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.loginTopAccent} />
          <View style={styles.loginBrandArea}>
            <BrandMark size={58} />
            <View><Text style={styles.loginBrandName}>track<Text style={styles.brandNameAccent}>it</Text></Text><Text style={styles.loginBrandCaption}>GESTIÓN DE ACTIVOS IT</Text></View>
          </View>
          <View style={styles.loginIntro}>
            <Text style={styles.loginEyebrow}>BIENVENIDO/A</Text>
            <Text style={styles.loginTitle}>Todo tu mundo IT,</Text>
            <Text style={styles.loginTitleAccent}>en un solo lugar.</Text>
            <Text style={styles.loginDescription}>Consultá tus activos, seguí tus solicitudes y mantenete al día desde tu celular.</Text>
          </View>
          <View style={styles.loginFormCard}>
            <Text style={styles.loginFormTitle}>Iniciá sesión</Text>
            <Text style={styles.inputLabel}>Correo electrónico</Text>
            <View style={styles.inputWrap}><Text style={styles.inputLeadingIcon}>✉</Text><TextInput value={email} onChangeText={(value) => { setEmail(value); setError(''); }} placeholder="nombre@empresa.com" placeholderTextColor={C.muted} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={styles.textInput} returnKeyType="next" accessibilityLabel="Correo electrónico" /></View>
            <Text style={styles.inputLabel}>Contraseña</Text>
            <View style={styles.inputWrap}><Text style={styles.inputLeadingIcon}>⌑</Text><TextInput value={password} onChangeText={(value) => { setPassword(value); setError(''); }} placeholder="Ingresá tu contraseña" placeholderTextColor={C.muted} secureTextEntry={!showPassword} autoCapitalize="none" style={styles.textInput} returnKeyType="done" onSubmitEditing={signIn} accessibilityLabel="Contraseña" /><Pressable onPress={() => setShowPassword((current) => !current)} hitSlop={8}><Text style={styles.showPasswordText}>{showPassword ? 'Ocultar' : 'Ver'}</Text></Pressable></View>
            {error ? <Text style={styles.loginError}>{error}</Text> : null}
            <Pressable onPress={signIn} style={({ pressed }) => [styles.loginButton, pressed && styles.buttonPressed]}><Text style={styles.loginButtonText}>Ingresar</Text><Text style={styles.loginButtonArrow}>›</Text></Pressable>
            <Text style={styles.loginHelper}>¿Problemas para ingresar? Contactá al equipo de IT.</Text>
          </View>
          <View style={styles.demoTag}><View style={styles.demoDot} /><Text style={styles.demoTagText}>ENTORNO DE DEMOSTRACIÓN</Text></View>
          <Text style={styles.demoDisclaimer}>Acceso simulado. Podés ingresar con cualquier correo y contraseña no vacíos; todavía no se validan credenciales reales.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
