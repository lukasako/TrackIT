import { Pressable, Text, View } from 'react-native';
import { Header } from '../components/Common';
import { C, styles } from '../theme';

type Props = { email: string; onBack: () => void; onSignOut: () => void; assetCount: number; openRequestCount: number };

export function ProfileScreen({ email, onBack, onSignOut, assetCount, openRequestCount }: Props) {
  return (
    <>
      <Header title="Mi perfil" subtitle="Tu cuenta en Track IT." onBack={onBack} />
      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>SM</Text></View>
        <Text style={styles.profileName}>Sofía Martínez</Text>
        <Text style={styles.profileRole}>Empleado</Text>
        <Text style={styles.profileEmail}>{email || 'sofia.martinez@empresa.com'}</Text>
        <View style={styles.profileDivider} />
        <View style={styles.profileDetailRow}><Text style={styles.profileDetailLabel}>Organización</Text><Text style={styles.profileDetailValue}>Empresa Demo</Text></View>
        <View style={styles.profileDetailRow}><Text style={styles.profileDetailLabel}>Activos asignados</Text><Text style={styles.profileDetailValue}>{assetCount}</Text></View>
        <View style={styles.profileDetailRow}><Text style={styles.profileDetailLabel}>Solicitudes abiertas</Text><Text style={styles.profileDetailValue}>{openRequestCount}</Text></View>
      </View>
      <View style={styles.infoBanner}><Text style={[styles.infoBannerIcon, { color: C.blue }]}>i</Text><Text style={styles.infoBannerText}>Perfil demostrativo. La identidad y los permisos se obtendrán del inicio de sesión real al integrar el backend.</Text></View>
      <Pressable style={styles.signOutButton} onPress={onSignOut}><Text style={styles.signOutText}>Cerrar sesión</Text></Pressable>
    </>
  );
}
