import { useEffect, useState } from 'react';
import { api } from '../api';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/useAuth';
import type { Page } from '../features/users/api';
export function useCatalog<T>(path: string | null) {
  const { user } = useAuth();
  const userId = user?.id;
  const [revision, setRevision] = useState(0);
  const key = `${userId}:${path}:${revision}`;
  const [state, setState] = useState<{ key: string; items: T[]; error: string }>({ key: '', items: [], error: '' });
  useEffect(() => {
    if (!path || !userId) return;
    let active = true;
    const controller = new AbortController();
    void (async () => {
      const items: T[] = [];
      for (let page = 0; ; page++) {
        const result = await api.request<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}page=${page}&size=100`, { signal: controller.signal });
        items.push(...result.items);
        if (page + 1 >= result.totalPages) break;
      }
      if (active) setState({ key, items, error: '' });
    })().catch(error => { if (active) setState({ key, items: [], error: errorMessage(error) }); });
    return () => { active = false; controller.abort(); };
  }, [key, path, userId]);
  return { ...(state.key === key ? { ...state, loading: false } : { items: [] as T[], error: '', loading: !!path }), reload: () => setRevision(value => value + 1) };
}
