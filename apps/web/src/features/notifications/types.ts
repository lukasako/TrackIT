export type NotificationType = "REQUEST" | "SHIPMENT" | "ASSET" | "SYSTEM";

export type NotificationRecord = {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  resourceType: string | null;
  resourceId: string | null;
  href: string | null;
  relatedCode: string | null;
};

export type NotificationFilter = "ALL" | "UNREAD" | "READ";
