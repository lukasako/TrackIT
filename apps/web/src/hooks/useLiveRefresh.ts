import { useEffect } from 'react';
import { useAuth } from '../auth/useAuth';
export function useLiveRefresh(refresh: () => void, enabled = true) {
  const { user } = useAuth(); const userId = user?.id;
  useEffect(() => {
    if (!enabled || !userId) return;
    const update = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', update); document.addEventListener('visibilitychange', update);
    const timer = window.setInterval(update, 60000);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [refresh, enabled, userId]);
}
