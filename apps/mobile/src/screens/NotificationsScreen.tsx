import { Pressable, Text, View } from 'react-native';
import { Header, NoticeRow } from '../components/Common';
import { styles } from '../theme';
import type { Notice } from '../types';

type Props = { notices: Notice[]; onMarkAllAsRead: () => void };

export function NotificationsScreen({ notices, onMarkAllAsRead }: Props) {
  const unreadCount = notices.filter((notice) => !notice.read).length;

  return (
    <>
      <Header title="Notificaciones" subtitle="Novedades importantes sobre tu espacio IT." />
      <View style={styles.noticeSummary}>
        <View><Text style={styles.noticeSummaryTitle}>{unreadCount === 0 ? 'Estás al día' : `Tenés ${unreadCount} avisos sin leer`}</Text><Text style={styles.noticeSummarySubtitle}>Te avisamos cuando algo requiere tu atención.</Text></View>
        {unreadCount > 0 ? <Pressable onPress={onMarkAllAsRead}><Text style={styles.textAction}>Marcar leídas</Text></Pressable> : null}
      </View>
      <View style={styles.card}>{notices.map((notice, index) => <View key={notice.id}>{index > 0 ? <View style={styles.rowDivider} /> : null}<NoticeRow notice={notice} /></View>)}</View>
      <Text style={styles.demoFootnote}>Vista demostrativa · Las notificaciones push se integrarán en una etapa posterior.</Text>
    </>
  );
}
