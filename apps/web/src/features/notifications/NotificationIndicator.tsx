import { useEffect, useState } from "react";

import { useAuth } from "../../auth/useAuth";
import { loadNotifications, NOTIFICATIONS_CHANGE_EVENT } from "./notificationStore";

function hasUnreadNotifications(userId: string | undefined): boolean {
  if (!userId) return false;
  return loadNotifications().some(
    (notification) => notification.recipientUserId === userId && notification.readAt === null,
  );
}

export function NotificationIndicator() {
  const { user } = useAuth();
  const [hasUnread, setHasUnread] = useState(() => hasUnreadNotifications(user?.id));

  useEffect(() => {
    const refresh = () => setHasUnread(hasUnreadNotifications(user?.id));

    window.addEventListener(NOTIFICATIONS_CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(NOTIFICATIONS_CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [user?.id]);

  if (!hasUnread) return null;

  return (
    <span
      className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#11141b]"
      role="img"
      aria-label="Hay notificaciones sin leer"
      title="Hay notificaciones sin leer"
    />
  );
}
