import { useState, type PropsWithChildren } from "react";

import { AuthContext } from "./auth-context";
import type { AuthenticatedUser } from "./roles";
import {
  restoreDemoSession,
  signInDemo,
  signOutDemo,
} from "./mockAuthService";

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthenticatedUser | null>(restoreDemoSession);

  async function login(email: string, password: string): Promise<AuthenticatedUser> {
    // La promesa mantiene una interfaz similar a la futura llamada al backend.
    // La autenticación actual sigue siendo únicamente una simulación local.
    const authenticatedUser = signInDemo(email, password);
    setUser(authenticatedUser);
    return authenticatedUser;
  }

  function logout() {
    signOutDemo();
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated: user !== null, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
