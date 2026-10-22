import { useState, type PropsWithChildren } from "react";

import { AuthContext } from "./auth-context";
import type { AuthContextValue } from "./auth-context";
import type { AuthenticatedUser } from "./roles";
import { restoreDemoSession, signInDemo, signOutDemo } from "./mockAuthService";

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthenticatedUser | null>(restoreDemoSession);

  async function login(email: string, password: string): Promise<AuthenticatedUser> {
    const authenticatedUser = await signInDemo(email, password);
    setUser(authenticatedUser);
    return authenticatedUser;
  }

  function logout() {
    signOutDemo();
    setUser(null);
  }

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}



