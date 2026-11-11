import { useEffect, useState, type PropsWithChildren } from "react";
import { AuthContext } from "./auth-context";
import type { AuthenticatedUser } from "./roles";
import { api } from "../api";
import { errorMessage, type Profile } from "../api/client";
function account(profile: Profile): AuthenticatedUser {
  return { ...profile, department: profile.department ?? "" };
}
export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const unsubscribe = api.subscribe((profile) => {
      if (active) setUser(profile ? account(profile) : null);
    });
    void api
      .restore()
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  async function login(email: string, password: string) {
    setError("");
    return account(await api.login(email, password));
  }
  async function logout() {
    setLoading(true);
    setError("");
    try {
      await api.logout();
    } catch {
      setError(
        "Se cerró la sesión local, pero no pudimos confirmar la revocación remota. Revisá tus sesiones desde otro acceso.",
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        loading,
        error,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
