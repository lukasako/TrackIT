import { useNotificationCount } from "./useNotificationCount";
export function NotificationIndicator() {
  const result = useNotificationCount();
  if (!result.data?.count) return null;
  return (
    <span
      className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#11141b]"
      role="img"
      aria-label="Hay notificaciones sin leer"
      title="Hay notificaciones sin leer"
    />
  );
}
