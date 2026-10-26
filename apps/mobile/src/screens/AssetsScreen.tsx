import { Text, View } from 'react-native';
import { AssetRow, Header, Pill, SectionTitle } from '../components/Common';
import { demoAssets } from '../data/demo';
import { styles } from '../theme';

export function AssetsScreen() {
  return (
    <>
      <Header title="Mis activos" subtitle="Los equipos y recursos asignados a vos." />
      <View style={styles.summaryStrip}>
        <View style={styles.summaryStripIcon}><Text style={styles.summaryStripIconText}>▣</Text></View>
        <View style={styles.summaryStripText}><Text style={styles.summaryStripTitle}>{demoAssets.length} activos asignados</Text><Text style={styles.summaryStripSubtitle}>Todos tus recursos en un solo lugar.</Text></View>
        <Pill label="Al día" tone="green" />
      </View>
      <View style={styles.sectionBlock}>
        <SectionTitle title="Inventario personal" />
        <View style={styles.card}>{demoAssets.map((asset, index) => <View key={asset.id}>{index > 0 ? <View style={styles.rowDivider} /> : null}<AssetRow asset={asset} /></View>)}</View>
      </View>
      <View style={styles.infoBanner}><Text style={styles.infoBannerIcon}>i</Text><Text style={styles.infoBannerText}>Si un equipo no aparece o los datos no son correctos, contactá al equipo de soporte IT.</Text></View>
      <Text style={styles.demoFootnote}>Datos de ejemplo · La información real se mostrará al conectar el backend.</Text>
    </>
  );
}
