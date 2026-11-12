import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { errorMessage } from "../api/client";
import { useAuth } from "../auth/useAuth";
export function useApi<T>(path: string | null) {
  const { user } = useAuth();
  const userId = user?.id;
  const [revision, setRevision] = useState(0);
  const key = `${userId}:${path}:${revision}`;
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ key: "", data: null, error: "", loading: false });
  useEffect(() => {
    if (!path || !userId) return;
    let active = true;
    const controller = new AbortController();
    void api
      .request<T>(path, { signal: controller.signal })
      .then((data) => {
        if (active) setState({ key, data, error: "", loading: false });
      })
      .catch((error) => {
        if (active)
          setState({
            key,
            data: null,
            error: errorMessage(error),
            loading: false,
          });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [key, path, userId]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return {
    ...(state.key === key ? state : { data: null, error: "", loading: !!path }),
    reload,
  };
}
