import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { BottomNavigation, TopBar } from './src/components/Common';
import { initialNotices } from './src/data/demo';
import { AssetsScreen } from './src/screens/AssetsScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { PlaceholderScreen } from './src/screens/PlaceholderScreen';
import { RequestsScreen } from './src/screens/RequestsScreen';
import { C, styles } from './src/theme';
import type { Screen, Tab } from './src/types';

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [email, setEmail] = useState('');
  const unreadCount = initialNotices.filter((notice) => !notice.read).length;
  const navigate = (tab: Tab) => { setActiveTab(tab); setScreen(tab); };

  if (screen === 'login') return <><StatusBar style="dark" /><LoginScreen onSignIn={(value) => { setEmail(value); setScreen('home'); setActiveTab('home'); }} /></>;

  const content = screen === 'home' ? <DashboardScreen onNavigate={navigate} />
    : screen === 'assets' ? <AssetsScreen />
    : screen === 'requests' ? <RequestsScreen />
    : <PlaceholderScreen title={{ notifications: 'Notificaciones', profile: 'Mi perfil', home: '', assets: '', requests: '', login: '' }[screen]} subtitle={{ notifications: 'En el próximo commit vas a poder consultar y marcar avisos como leídos.', profile: `Sesión demostrativa iniciada como ${email}.`, home: '', assets: '', requests: '', login: '' }[screen]} />;

  return <View style={styles.root}><StatusBar style="dark" /><View style={styles.appShell}><TopBar onProfile={() => setScreen('profile')} onNotifications={() => navigate('notifications')} unreadCount={unreadCount} /><ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>{content}<View style={styles.bottomSpacer} /></ScrollView><BottomNavigation active={activeTab} onNavigate={navigate} unreadCount={unreadCount} /></View></View>;
}
