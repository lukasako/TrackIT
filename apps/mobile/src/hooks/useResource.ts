import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";
import { useSession } from "../auth/SessionProvider";
import { subscribeResource } from "../api/resourceEvents";
import { errorMessage } from "../api/client";
import type { Page } from "../api/contracts";

export function useResource<T>(path: string) {
  const { client } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const result = await client!.request<T>(path);
      if (id === sequence.current) setData(result);
    } catch (failure) {
      if (id === sequence.current) {
        setData(null);
        setError(errorMessage(failure));
      }
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [client, path]);
  useFocusEffect(
    useCallback(() => {
      setData(null);
      void reload();
      const unsubscribe = subscribeResource(path, reload);
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") void reload();
      });
      return () => {
        ++sequence.current;
        subscription.remove();
        unsubscribe();
      };
    }, [reload, path]),
  );
  return { data, loading, error, reload };
}
export function usePage<T>(path: string) {
  const [page, setPage] = useState(0);
  const resource = useResource<Page<T>>(
    `${path}${path.includes("?") ? "&" : "?"}page=${page}&size=20`,
  );
  return {
    ...resource,
    page,
    goTo: (value: number) => setPage(Math.max(0, value)),
    previous: () => setPage((n) => Math.max(0, n - 1)),
    next: () => setPage((n) => n + 1),
  };
}
