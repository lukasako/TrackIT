import { ThemedText as Text } from "./ThemedText";
import { Pressable, View } from "react-native";
import {
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  House,
  Package,
  Workflow,
  type LucideIcon,
} from "lucide-react-native";
import { requestStatuses } from "../api/presentation";
import { useTheme } from "../ThemeProvider";
import type { Asset, Notice, RequestItem, RequestStatus, Tab } from "../types";

export function BrandMark({ size = 44 }: { size?: number }) {
  const { C, styles } = useTheme();
  return (
    <View
      style={[
        styles.brandMark,
        { width: size, height: size, borderRadius: size * 0.28 },
      ]}
    >
      <Boxes size={size * 0.56} color={C.onPrimary} strokeWidth={2} />
    </View>
  );
}

export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={styles.actionButton}
        >
          <Text style={styles.textAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Pill({
  label,
  tone = "teal",
}: {
  label: string;
  tone?: "teal" | "green" | "amber" | "blue" | "red" | "gray";
}) {
  const { styles } = useTheme();
  const toneStyle = {
    teal: { container: styles.pillTeal, text: styles.pillTextTeal },
    green: { container: styles.pillGreen, text: styles.pillTextGreen },
    amber: { container: styles.pillAmber, text: styles.pillTextAmber },
    blue: { container: styles.pillBlue, text: styles.pillTextBlue },
    red: { container: styles.pillRed, text: styles.pillTextRed },
    gray: { container: styles.pillGray, text: styles.pillTextGray },
  }[tone];
  return (
    <View style={[styles.pill, toneStyle.container]}>
      <Text style={[styles.pillText, toneStyle.text]}>{label}</Text>
    </View>
  );
}

export function RequestStatusPill({ status }: { status: RequestStatus }) {
  const tone =
    status === "RESOLVED" || status === "CLOSED"
      ? "green"
      : status === "IN_PROGRESS"
        ? "blue"
        : "amber";
  return <Pill label={requestStatuses[status]} tone={tone} />;
}

export function TopBar({
  onProfile,
  onNotifications,
  unreadCount,
  initials,
}: {
  initials: string;
  onProfile: () => void;
  onNotifications: () => void;
  unreadCount: number;
}) {
  const { C, styles } = useTheme();
  return (
    <View style={styles.topBar}>
      <View style={styles.brandLockup}>
        <BrandMark size={38} />
        <View>
          <Text style={styles.brandName}>
            Track <Text style={styles.brandNameAccent}>IT</Text>
          </Text>
          <Text style={styles.brandCaption}>TU ESPACIO DE TRABAJO</Text>
        </View>
      </View>
      <View style={styles.topBarActions}>
        <Pressable
          style={styles.iconButton}
          onPress={onNotifications}
          accessibilityLabel="Ver notificaciones"
        >
          <Bell size={20} color={C.ink} />
          {unreadCount > 0 ? <View style={styles.notificationDot} /> : null}
        </Pressable>
        <Pressable
          onPress={onProfile}
          style={styles.avatar}
          accessibilityLabel="Abrir perfil"
        >
          <Text style={styles.avatarText}>{initials}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function BottomNavigation({
  active,
  onNavigate,
  unreadCount,
}: {
  active: Tab;
  onNavigate: (tab: Tab) => void;
  unreadCount: number;
}) {
  const { C, styles } = useTheme();
  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    { id: "home", label: "Inicio", icon: House },
    { id: "assets", label: "Mis activos", icon: Package },
    { id: "requests", label: "Solicitudes", icon: Workflow },
    { id: "notifications", label: "Avisos", icon: Bell },
  ];
  return (
    <View style={styles.bottomNav}>
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onNavigate(tab.id)}
            style={styles.navItem}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <View
              style={[styles.navIconWrap, selected && styles.navIconWrapActive]}
            >
              <tab.icon
                size={21}
                color={selected ? C.primary : C.secondary}
                strokeWidth={selected ? 2.4 : 2}
              />
              {tab.id === "notifications" && unreadCount > 0 ? (
                <View style={styles.navDot} />
              ) : null}
            </View>
            <Text style={[styles.navLabel, selected && styles.navLabelActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AssetRow({
  asset,
  compact = false,
}: {
  asset: Asset;
  compact?: boolean;
}) {
  const { C, styles } = useTheme();
  return (
    <View style={styles.listRow}>
      <View style={styles.assetIconBox}>
        <Package size={23} color={C.primary} />
      </View>
      <View style={styles.listRowContent}>
        <Text style={styles.listRowTitle}>{asset.name}</Text>
        <Text style={styles.listRowSubtitle}>
          {compact ? asset.category : `${asset.category} · ${asset.code}`}
        </Text>
        {!compact ? (
          <Text style={styles.assetDetail}>{asset.detail}</Text>
        ) : null}
      </View>
      <View style={styles.rowEnd}>
        <View
          style={[
            styles.smallStatusDot,
            asset.status !== "ACTIVE" && { backgroundColor: C.amber },
          ]}
        />
        <Text
          style={[
            styles.assignedLabel,
            asset.status !== "ACTIVE" && { color: C.amber },
          ]}
        >
          {
            { ACTIVE: "Activo", INACTIVE: "Inactivo", LOST: "Extraviado" }[
              asset.status
            ]
          }
        </Text>
        {!compact ? <ChevronRight size={19} color={C.muted} /> : null}
      </View>
    </View>
  );
}

export function RequestRow({ item }: { item: RequestItem }) {
  const { C, styles } = useTheme();
  return (
    <View style={styles.requestRow}>
      <View
        style={[
          styles.requestIconBox,
          (item.status === "RESOLVED" || item.status === "CLOSED") &&
            styles.requestIconGreen,
        ]}
      >
        <Workflow size={20} color={C.primary} />
      </View>
      <View style={styles.requestContent}>
        <Text style={styles.listRowTitle}>{item.title}</Text>
        <Text style={styles.listRowSubtitle}>
          {item.code} · {item.category}
        </Text>
        <Text style={styles.requestDate}>{item.date}</Text>
        <View style={{ alignSelf: "flex-start", marginTop: 8 }}>
          <RequestStatusPill status={item.status} />
        </View>
      </View>
    </View>
  );
}

export function NoticeRow({ notice }: { notice: Notice }) {
  const { C, styles } = useTheme();
  return (
    <View style={[styles.noticeRow, !notice.read && styles.noticeUnread]}>
      <View style={styles.noticeIconBox}>
        <Bell size={21} color={C.primary} />
      </View>
      <View style={styles.noticeContent}>
        <View style={styles.noticeTitleLine}>
          <Text style={styles.noticeTitle}>{notice.title}</Text>
          {!notice.read ? <View style={styles.noticeUnreadDot} /> : null}
        </View>
        <Text style={styles.noticeDescription}>{notice.description}</Text>
        <Text style={styles.noticeTime}>{notice.time}</Text>
      </View>
    </View>
  );
}

export function Header({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack?: () => void;
}) {
  const { C, styles } = useTheme();
  return (
    <View style={styles.pageHeader}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <ChevronLeft size={22} color={C.ink} />
        </Pressable>
      ) : null}
      <View style={styles.pageHeaderText}>
        <Text style={styles.pageTitle}>{title}</Text>
        <Text style={styles.pageSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}
