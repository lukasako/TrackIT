import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import * as SecureStore from "expo-secure-store";
import {
  ApiClient,
  errorMessage,
  validateBaseUrl,
  type StoredSession,
} from "../api/client";
import type { Profile } from "../api/contracts";

const key = "trackit.mobile.session.v1";
const context = createContext<{
  client: ApiClient | null;
  user: Profile | null;
  loading: boolean;
  error: string;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<boolean>;
} | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [client] = useState(() => {
    try {
      return new ApiClient(
        validateBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL, __DEV__),
        {
          async read() {
            const raw = await SecureStore.getItemAsync(key);
            return raw ? (JSON.parse(raw) as StoredSession) : null;
          },
          async write(value) {
            await SecureStore.setItemAsync(key, JSON.stringify(value), {
              keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
            });
          },
          async clear() {
            await SecureStore.deleteItemAsync(key);
          },
        },
      );
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!client) return;
    let mounted = true;
    client.onSession((value) => {
      if (mounted) setUser(value);
    });
    client
      .restore()
      .catch((failure: unknown) => {
        if (mounted) setError(errorMessage(failure));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [client]);
  return (
    <context.Provider
      value={{
        client,
        user,
        loading: client ? loading : false,
        error: client
          ? error
          : "Configurá EXPO_PUBLIC_API_BASE_URL para conectar Track IT.",
        async login(email, password) {
          if (!client) throw new Error();
          setError("");
          await client.login(email, password);
        },
        async logout() {
          if (!client) return true;
          setLoading(true);
          try {
            return await client.logout();
          } finally {
            setLoading(false);
          }
        },
      }}
    >
      {children}
    </context.Provider>
  );
}
export function useSession() {
  const value = useContext(context);
  if (!value) throw new Error("SessionProvider required");
  return value;
}
