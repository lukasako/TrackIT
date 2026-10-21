import type { NotificationRecord, NotificationType } from "./types";

export const NOTIFICATIONS_STORAGE_KEY = "track-it-notifications-demo-v1";
export const NOTIFICATIONS_CHANGE_EVENT = "track-it-notifications-changed";

const initialNotifications: NotificationRecord[] = [
  {
    id: "demo-notification-001",
    recipientUserId: "demo-employee",
    type: "REQUEST",
    title: "Tu solicitud está en curso",
    message: "Soporte IT comenzó a trabajar en tu solicitud de conexión VPN.",
    createdAt: "2026-10-20T13:15:00.000Z",
    readAt: null,
    href: "/solicitudes",
    relatedCode: "SOL-0001",
  },
  {
    id: "demo-notification-002",
    recipientUserId: "demo-employee",
    type: "SHIPMENT",
    title: "Tu envío está en tránsito",
    message: "El envío de tu kit de ingreso se encuentra en camino.",
    createdAt: "2026-10-18T15:30:00.000Z",
    readAt: "2026-10-18T16:00:00.000Z",
    href: "/envios",
    relatedCode: "ENV-2026-0001",
  },
  {
    id: "demo-notification-003",
    recipientUserId: "demo-manager",
    type: "REQUEST",
    title: "Solicitud pendiente de aprobación",
    message: "Lucía Gómez solicitó un monitor adicional y necesita tu aprobación.",
    createdAt: "2026-10-20T10:30:00.000Z",
    readAt: null,
    href: "/solicitudes",
    relatedCode: "SOL-0002",
  },
  {
    id: "demo-notification-004",
    recipientUserId: "demo-support",
    type: "REQUEST",
    title: "Nueva solicitud de soporte",
    message: "Hay una solicitud de soporte pendiente de revisión.",
    createdAt: "2026-10-20T09:00:00.000Z",
    readAt: null,
    href: "/solicitudes",
    relatedCode: "SOL-0003",
  },
  {
    id: "demo-notification-005",
    recipientUserId: "demo-support",
    type: "SHIPMENT",
    title: "Envío pendiente de aprobación",
    message: "Hay un envío pendiente que requiere revisión antes de su preparación.",
    createdAt: "2026-10-19T12:00:00.000Z",
    readAt: "2026-10-19T12:30:00.000Z",
    href: "/envios",
    relatedCode: "ENV-2026-0003",
  },
  {
    id: "demo-notification-006",
    recipientUserId: "demo-hr",
    type: "SYSTEM",
    title: "Revisá los procesos de ingreso y egreso",
    message: "Hay procesos de ciclo de empleado que requieren seguimiento.",
    createdAt: "2026-10-20T08:45:00.000Z",
    readAt: null,
    href: "/ciclo-empleado",
    relatedCode: "CICLO",
  },
  {
    id: "demo-notification-007",
    recipientUserId: "demo-admin",
    type: "ASSET",
    title: "Revisión del inventario",
    message: "Recordatorio de revisar el estado y la asignación de los activos registrados.",
    createdAt: "2026-10-19T14:00:00.000Z",
    readAt: null,
    href: "/activos",
    relatedCode: "INV",
  },
];

function isNotificationRecord(value: unknown): value is NotificationRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string"
    && typeof item.recipientUserId === "string"
    && ["REQUEST", "SHIPMENT", "ASSET", "SYSTEM"].includes(String(item.type))
    && typeof item.title === "string"
    && typeof item.message === "string"
    && typeof item.createdAt === "string"
    && (item.readAt === null || typeof item.readAt === "string")
    && typeof item.href === "string"
    && typeof item.relatedCode === "string";
}

export function loadNotifications(): NotificationRecord[] {
  try {
    const stored = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!stored) {
      localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(initialNotifications));
      return initialNotifications;
    }
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every(isNotificationRecord) ? parsed : initialNotifications;
  } catch {
    return initialNotifications;
  }
}

export function persistNotifications(notifications: NotificationRecord[]): boolean {
  try {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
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
