import { useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { BottomNavigation, TopBar } from './src/components/Common';
import { demoRequests, initialNotices } from './src/data/demo';
import { AssetsScreen } from './src/screens/AssetsScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { PlaceholderScreen } from './src/screens/PlaceholderScreen';
import { RequestsScreen } from './src/screens/RequestsScreen';
import { C, styles } from './src/theme';
import type { Notice, Screen, Tab } from './src/types';

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [email, setEmail] = useState('');
  const [notices, setNotices] = useState<Notice[]>(initialNotices);
  const unreadCount = useMemo(() => notices.filter((notice) => !notice.read).length, [notices]);
  const navigate = (tab: Tab) => { setActiveTab(tab); setScreen(tab); };
  const markAllAsRead = () => setNotices((current) => current.map((notice) => ({ ...notice, read: true })));

  if (screen === 'login') return <><StatusBar style="dark" /><LoginScreen onSignIn={(value) => { setEmail(value); setScreen('home'); setActiveTab('home'); }} /></>;

  const content = screen === 'home' ? <DashboardScreen onNavigate={navigate} />
    : screen === 'assets' ? <AssetsScreen />
    : screen === 'requests' ? <RequestsScreen />
    : screen === 'notifications' ? <NotificationsScreen notices={notices} onMarkAllAsRead={markAllAsRead} />
    : <PlaceholderScreen title="Mi perfil" subtitle={`Sesión demostrativa iniciada como ${email}.`} />;

  return <View style={styles.root}><StatusBar style="dark" /><View style={styles.appShell}><TopBar onProfile={() => setScreen('profile')} onNotifications={() => navigate('notifications')} unreadCount={unreadCount} /><ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>{content}<View style={styles.bottomSpacer} /></ScrollView><BottomNavigation active={activeTab} onNavigate={navigate} unreadCount={unreadCount} /></View></View>;
}
