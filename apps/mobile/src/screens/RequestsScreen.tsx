import { Alert, Pressable, Text, View } from 'react-native';
import { Header, RequestRow, SectionTitle } from '../components/Common';
import { demoRequests } from '../data/demo';
import { C, styles } from '../theme';

export function RequestsScreen() {
  const openCount = demoRequests.filter((request) => request.status !== 'Resuelta').length;
  const resolvedCount = demoRequests.filter((request) => request.status === 'Resuelta').length;

  return (
    <>
      <Header title="Solicitudes" subtitle="Seguí el estado de tus consultas a IT." />
      <View style={styles.requestSummaryRow}>
        <View style={styles.requestSummaryCard}><Text style={styles.requestSummaryValue}>{String(openCount).padStart(2, '0')}</Text><Text style={styles.requestSummaryLabel}>En proceso</Text></View>
        <View style={styles.requestSummaryCard}><Text style={[styles.requestSummaryValue, { color: C.green }]}>{String(resolvedCount).padStart(2, '0')}</Text><Text style={styles.requestSummaryLabel}>Resueltas</Text></View>
      </View>
      <View style={styles.sectionBlock}>
        <SectionTitle title="Todas mis solicitudes" />
        <View style={styles.card}>{demoRequests.map((request, index) => <View key={request.id}>{index > 0 ? <View style={styles.rowDivider} /> : null}<RequestRow item={request} /></View>)}</View>
      </View>
      <Pressable style={styles.newRequestButton} onPress={() => Alert.alert('Próximamente', 'La creación de solicitudes estará disponible cuando integremos el backend.')}><Text style={styles.newRequestPlus}>＋</Text><Text style={styles.newRequestText}>Nueva solicitud</Text></Pressable>
      <Text style={styles.demoFootnote}>Datos de ejemplo · Las solicitudes todavía no están conectadas al servidor.</Text>
    </>
  );
}
