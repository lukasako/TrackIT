export type NotificationType = "REQUEST" | "SHIPMENT" | "ASSET" | "SYSTEM";

export type NotificationRecord = {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  href: string;
  relatedCode: string;
};

export type NotificationFilter = "ALL" | "UNREAD" | "READ";
