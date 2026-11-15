import { Slot, router, usePathname } from "expo-router";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomNavigation, TopBar } from "../../components/Common";
import { useSession } from "../../auth/SessionProvider";
import { useResource } from "../../hooks/useResource";
import { initials } from "../../api/presentation";
import { PushProvider } from "../../push/PushProvider";
import type { Tab } from "../../types";
import { useTheme } from "../../ThemeProvider";
export default function PrivateLayout() {
  const { styles } = useTheme();
  const { user } = useSession();
  const pathname = usePathname();
  const unread = useResource<{ count: number }>(
    "/me/notifications/unread-count",
  );
  const active: Tab = pathname.startsWith("/assets")
    ? "assets"
    : pathname.startsWith("/requests")
      ? "requests"
      : pathname.startsWith("/notifications")
        ? "notifications"
        : "home";
  const navigate = (tab: Tab) =>
    router.navigate(tab === "home" ? "/" : `/${tab}`);
  return (
    <PushProvider key={user!.id}>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <SafeAreaView style={styles.root}>
          <TopBar
            initials={initials(user!.firstName, user!.lastName)}
            onProfile={() => router.push("/profile")}
            onNotifications={() => navigate("notifications")}
            unreadCount={unread.data?.count ?? 0}
          />
          <ScrollView
            key={pathname}
            style={styles.pageScroll}
            contentContainerStyle={styles.pageContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <Slot />
            <View style={styles.bottomSpacer} />
          </ScrollView>
          <BottomNavigation
            active={active}
            onNavigate={navigate}
            unreadCount={unread.data?.count ?? 0}
          />
        </SafeAreaView>
      </KeyboardAvoidingView>
    </PushProvider>
  );
}
