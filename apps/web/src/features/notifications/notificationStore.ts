import type { NotificationRecord, NotificationType } from "./types";
import { integrationPending } from "../integrationPending";

export const NOTIFICATIONS_CHANGE_EVENT = "track-it-notifications-changed";

export function loadNotifications(): NotificationRecord[] {
  return integrationPending();
}

export function persistNotifications(notifications: NotificationRecord[]): boolean {
  void [notifications];
  return integrationPending();
}

export function markNotificationRead(notification: NotificationRecord, read: boolean): NotificationRecord {
  return { ...notification, readAt: read ? notification.readAt ?? new Date().toISOString() : null };
}

export function getNotificationTypeLabel(type: NotificationType): string {
  const labels: Record<NotificationType, string> = {
    REQUEST: "Solicitudes",
    SHIPMENT: "Envíos",
    ASSET: "Activos",
    SYSTEM: "Sistema",
  };
  return labels[type];
}
