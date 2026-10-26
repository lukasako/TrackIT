import { Text, View } from 'react-native';
import { styles } from '../theme';

export function PlaceholderScreen({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={{ minHeight: 250, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 }}>
      <Text style={styles.pageTitle}>{title}</Text>
      <Text style={[styles.pageSubtitle, { textAlign: 'center' }]}>{subtitle}</Text>
      <Text style={[styles.demoFootnote, { marginTop: 18 }]}>Módulo demostrativo · Se incorporará en los siguientes commits.</Text>
    </View>
  );
}
