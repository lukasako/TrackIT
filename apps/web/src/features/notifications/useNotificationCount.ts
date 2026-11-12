import { useEffect } from 'react';
import { useAuth } from '../../auth/useAuth';
import { useApi } from '../../hooks/useApi';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
const eventName = 'trackit-notifications-changed';
export function notificationsChanged(userId: string) { window.dispatchEvent(new CustomEvent(eventName, { detail: userId })); }
export function useNotificationCount() {
  const { user } = useAuth(); const id = user?.id;
  const result = useApi<{ count: number }>('/me/notifications/unread-count');
  const reload = result.reload;
  useLiveRefresh(reload);
  useEffect(() => { const update = (event: Event) => { if ((event as CustomEvent).detail === id) reload(); }; window.addEventListener(eventName, update); return () => window.removeEventListener(eventName, update); }, [id, reload]);
  return result;
}
