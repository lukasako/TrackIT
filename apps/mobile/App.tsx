import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { BottomNavigation, TopBar } from './src/components/Common';
import { initialNotices } from './src/data/demo';
import { LoginScreen } from './src/screens/LoginScreen';
import { PlaceholderScreen } from './src/screens/PlaceholderScreen';
import { C, styles } from './src/theme';
import type { Screen, Tab } from './src/types';

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [email, setEmail] = useState('');
  const unreadCount = initialNotices.filter((notice) => !notice.read).length;

  const navigate = (tab: Tab) => {
    setActiveTab(tab);
    setScreen(tab);
  };

  if (screen === 'login') {
    return <><StatusBar style="dark" /><LoginScreen onSignIn={(value) => { setEmail(value); setScreen('home'); setActiveTab('home'); }} /></>;
  }

  const placeholder = {
    home: { title: `¡Hola, ${email.split('@')[0] || 'Sofía'}!`, subtitle: 'Tu espacio de activos, solicitudes y novedades de IT.' },
    assets: { title: 'Mis activos', subtitle: 'En el próximo commit vas a poder consultar tus equipos asignados.' },
    requests: { title: 'Solicitudes', subtitle: 'En el próximo commit vas a poder consultar tus solicitudes de soporte.' },
    notifications: { title: 'Notificaciones', subtitle: 'En el próximo commit vas a poder consultar y marcar avisos como leídos.' },
    profile: { title: 'Mi perfil', subtitle: `Sesión demostrativa iniciada como ${email}.` },
    login: { title: '', subtitle: '' },
  }[screen];

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.appShell}>
        <TopBar onProfile={() => setScreen('profile')} onNotifications={() => navigate('notifications')} unreadCount={unreadCount} />
        <ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
          <PlaceholderScreen title={placeholder.title} subtitle={placeholder.subtitle} />
          <View style={styles.bottomSpacer} />
        </ScrollView>
        <BottomNavigation active={activeTab} onNavigate={navigate} unreadCount={unreadCount} />
      </View>
    </View>
  );
}
