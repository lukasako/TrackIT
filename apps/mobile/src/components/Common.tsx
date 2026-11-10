import { Pressable, Text, View } from "react-native";
import { requestStatuses } from "../api/presentation";
import { C, styles } from "../theme";
import type { Asset, Notice, RequestItem, RequestStatus, Tab } from "../types";

export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <View
      style={[
        styles.brandMark,
        { width: size, height: size, borderRadius: size * 0.28 },
      ]}
    >
      <View style={styles.brandMarkInner}>
        <View style={styles.brandMarkBar} />
        <View style={styles.brandMarkDot} />
      </View>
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
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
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
  return (
    <View style={styles.topBar}>
      <View style={styles.brandLockup}>
        <BrandMark size={38} />
        <View>
          <Text style={styles.brandName}>
            track<Text style={styles.brandNameAccent}>it</Text>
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
          <Text style={styles.headerIcon}>♧</Text>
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
  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: "home", label: "Inicio", icon: "⌂" },
    { id: "assets", label: "Mis activos", icon: "▣" },
    { id: "requests", label: "Solicitudes", icon: "☷" },
    { id: "notifications", label: "Avisos", icon: "♧" },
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
              <Text style={[styles.navIcon, selected && styles.navIconActive]}>
                {tab.icon}
              </Text>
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
  return (
    <View style={styles.listRow}>
      <View style={styles.assetIconBox}>
        <Text style={styles.assetIcon}>{asset.icon}</Text>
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
        {!compact ? <Text style={styles.rowChevron}>›</Text> : null}
      </View>
    </View>
  );
}

export function RequestRow({ item }: { item: RequestItem }) {
  return (
    <View style={styles.requestRow}>
      <View
        style={[
          styles.requestIconBox,
          (item.status === "RESOLVED" || item.status === "CLOSED") &&
            styles.requestIconGreen,
        ]}
      >
        <Text style={styles.requestIcon}>{item.icon}</Text>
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
  return (
    <View style={[styles.noticeRow, !notice.read && styles.noticeUnread]}>
      <View style={styles.noticeIconBox}>
        <Text style={styles.noticeIcon}>{notice.icon}</Text>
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
  return (
    <View style={styles.pageHeader}>
      {onBack ? (
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
      ) : null}
      <View style={styles.pageHeaderText}>
        <Text style={styles.pageTitle}>{title}</Text>
        <Text style={styles.pageSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}
