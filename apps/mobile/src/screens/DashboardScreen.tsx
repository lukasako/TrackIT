import { Pressable, Text, View } from 'react-native';
import { AssetRow, RequestRow, SectionTitle } from '../components/Common';
import { demoAssets, demoRequests } from '../data/demo';
import { C, styles } from '../theme';
import type { Tab } from '../types';

type Props = { onNavigate: (tab: Tab) => void };

export function DashboardScreen({ onNavigate }: Props) {
  const openRequests = demoRequests.filter((request) => request.status !== 'Resuelta').length;

  return (
    <>
      <View style={styles.greetingBlock}>
        <Text style={styles.greetingEyebrow}>MI ESPACIO</Text>
        <Text style={styles.greetingTitle}>¡Hola, Sofía! <Text style={styles.wave}>✦</Text></Text>
        <Text style={styles.greetingSubtitle}>Esto es lo que pasa con tus recursos IT.</Text>
      </View>

      <View style={styles.metricRow}>
        <View style={[styles.metricCard, styles.metricCardPrimary]}>
          <View style={styles.metricTopLine}><Text style={styles.metricIconPrimary}>▣</Text><Text style={[styles.metricMicroLabel, styles.metricMicroLabelPrimary]}>ASIGNADOS</Text></View>
          <Text style={[styles.metricValue, styles.metricValuePrimary]}>{String(demoAssets.length).padStart(2, '0')}</Text>
          <Text style={[styles.metricCaption, styles.metricCaptionPrimary]}>activos a tu cargo</Text>
          <Pressable onPress={() => onNavigate('assets')} style={styles.metricLink}><Text style={[styles.metricLinkText, { color: '#77DED3' }]}>Ver mis activos ›</Text></Pressable>
        </View>
        <View style={styles.metricCard}>
          <View style={styles.metricTopLine}><Text style={styles.metricIcon}>☷</Text><Text style={styles.metricMicroLabel}>SOLICITUDES</Text></View>
          <Text style={styles.metricValue}>{String(openRequests).padStart(2, '0')}</Text>
          <Text style={styles.metricCaption}>pendientes de cierre</Text>
          <Pressable onPress={() => onNavigate('requests')} style={styles.metricLink}><Text style={styles.metricLinkText}>Ver solicitudes ›</Text></Pressable>
        </View>
      </View>

      <View style={styles.sectionBlock}>
        <SectionTitle title="Mis activos" action="Ver todos" onAction={() => onNavigate('assets')} />
        <View style={styles.card}>{demoAssets.slice(0, 2).map((asset, index) => <View key={asset.id}>{index > 0 ? <View style={styles.rowDivider} /> : null}<AssetRow asset={asset} compact /></View>)}</View>
      </View>

      <View style={styles.sectionBlock}>
        <SectionTitle title="Solicitudes recientes" action="Ver todas" onAction={() => onNavigate('requests')} />
        <View style={styles.card}>{demoRequests.slice(0, 2).map((request, index) => <View key={request.id}>{index > 0 ? <View style={styles.rowDivider} /> : null}<RequestRow item={request} /></View>)}</View>
      </View>

      <Pressable style={styles.helpBanner} onPress={() => onNavigate('requests')}>
        <View style={styles.helpIconCircle}><Text style={styles.helpIcon}>?</Text></View>
        <View style={styles.helpTextBlock}><Text style={styles.helpTitle}>¿Necesitás ayuda?</Text><Text style={styles.helpDescription}>Consultá tus solicitudes de soporte.</Text></View>
        <Text style={styles.helpArrow}>›</Text>
      </Pressable>
    </>
  );
}
